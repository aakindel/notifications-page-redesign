#!/usr/bin/env node
// A machine-wide semaphore for heavy checks (a full e2e shard, a full Vitest
// run, a full unit run) plus Next and Convex port reservations. Every project
// and checkout on the machine shares one state file, so parallel runs never
// oversubscribe the CPU or pick the same port.
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  endEvent,
  machineLoad,
  startEvent,
  underLoad,
} from "./sdlc-timing.mjs";

const STATE_FILE = "state.json";
const MUTEX = "mutex";
const MUTEX_TIMEOUT_MS = 30_000;
// A mutex folder with no pid file yet belongs to a creator between mkdir and
// write. Only an older one is treated as abandoned.
const MUTEX_PID_GRACE_MS = 10_000;
const POLL_MS = 1000;
const NOTICE_MS = 30_000;
// verification-lifecycle.sh's verification_stop bounds. HEAVY_LOCK_STOP_MS
// shortens the wait before SIGKILL, for tests.
const STOP_WAIT_MS = 20_000;
const SIGNAL_CODES = { SIGINT: 130, SIGTERM: 143 };
// load --wait polls this often, for at most this long. A run's own shards keep
// the 1-minute average high for a while after they stop.
const LOAD_POLL_MS = 10_000;
const LOAD_WAIT_MS = 180_000;
const USAGE = [
  "Usage: node heavy-lock.mjs <command>",
  "  run [--label TEXT] [--root DIR] [--weight N | --exclusive] -- <command...>",
  "  check --pid PID [--weight N | --exclusive]",
  "  free",
  "  load [--wait]",
  "  status",
  "  reserve-port (--range A-B | --port P) [--width W] --holder PID [--label TEXT]",
  "  release-port <port> --holder PID",
].join("\n");

class UsageError extends Error {}
class Refusal extends Error {}

// Never derived from TMPDIR or os.tmpdir(): Claude's sandbox and other shells
// set different values, and every caller must share one folder.
export function lockDir(env = process.env) {
  if (env.HEAVY_LOCK_DIR) return path.resolve(env.HEAVY_LOCK_DIR);
  return `/tmp/claude-${process.getuid()}/heavy-lock`;
}

export function defaultSlots(cores) {
  return Math.max(1, Math.floor(cores / 3));
}

export function slotCount(env = process.env) {
  const value = env.HEAVY_LOCK_SLOTS;
  if (value === undefined || value === "")
    return defaultSlots(os.availableParallelism());
  if (!/^[1-9]\d*$/.test(value))
    throw new UsageError("HEAVY_LOCK_SLOTS must be a positive integer");
  return Number(value);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(dir);
  if (stat.isSymbolicLink() || !stat.isDirectory())
    throw new Refusal(`${dir} is not a real folder`);
  if (stat.uid !== process.getuid())
    throw new Refusal(`${dir} is owned by another user`);
}

const sleepSync = (ms) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

export function groupAlive(pgid) {
  if (!Number.isInteger(pgid) || pgid <= 1) return false;
  try {
    process.kill(-pgid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

// A reservation, a top-level holder or one of its nested entries, lives while
// its process group does. Before the command is spawned it has no group yet,
// so the wrapper's own pid stands in.
const reservationAlive = (entry) =>
  groupAlive(entry.pgid) || pidAlive(entry.pid);
// The nested reservations that keep(entry) accepts, plus every reservation
// between one of them and its holder. A dead middle reservation then still
// charges its live descendants' weight to the reservation that lent to it.
function withAncestors(nested, keep) {
  const byToken = new Map(nested.map((entry) => [entry.token, entry]));
  const kept = new Set();
  for (const entry of nested) {
    if (!keep(entry)) continue;
    for (
      let current = entry;
      current && !kept.has(current.token);
      current = byToken.get(current.parentToken)
    )
      kept.add(current.token);
  }
  return nested.filter((entry) => kept.has(entry.token));
}
// A top-level holder also stays while a nested group it lent weight to runs
// on, so its slots are never handed out under a live descendant.
function pruneHolder(holder) {
  if (Array.isArray(holder.nested))
    holder.nested = withAncestors(holder.nested, reservationAlive);
  return reservationAlive(holder) || (holder.nested?.length ?? 0) > 0;
}
const portAlive = (record) => pidAlive(record.holderPid);

function readMutexPid(dir) {
  try {
    const value = fs.readFileSync(path.join(dir, "pid"), "utf8").trim();
    return /^\d+$/.test(value) ? Number(value) : null;
  } catch {
    return null;
  }
}

function abandoned(mutex) {
  const pid = readMutexPid(mutex);
  if (pid !== null) return pid !== process.pid && !pidAlive(pid);
  try {
    return Date.now() - fs.statSync(mutex).mtimeMs > MUTEX_PID_GRACE_MS;
  } catch {
    return false;
  }
}

function acquireMutex(dir) {
  const mutex = path.join(dir, MUTEX);
  const deadline = Date.now() + MUTEX_TIMEOUT_MS;
  for (;;) {
    try {
      fs.mkdirSync(mutex);
      fs.writeFileSync(path.join(mutex, "pid"), `${process.pid}\n`);
      return mutex;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    if (abandoned(mutex)) {
      const seen = readMutexPid(mutex);
      const stale = path.join(
        dir,
        `${MUTEX}.stale-${randomBytes(4).toString("hex")}`
      );
      try {
        // Only one reclaimer's rename succeeds.
        fs.renameSync(mutex, stale);
        if (readMutexPid(stale) !== seen) {
          // A live owner replaced the dead one between the check and the
          // rename: give its folder back.
          try {
            fs.renameSync(stale, mutex);
          } catch {
            // Another process already holds a new mutex.
          }
        } else fs.rmSync(stale, { recursive: true, force: true });
      } catch {
        // Another reclaimer won.
      }
      continue;
    }
    if (Date.now() > deadline)
      throw new Refusal(`timed out waiting for ${mutex}`);
    sleepSync(10 + Math.floor(Math.random() * 20));
  }
}

function emptyState() {
  return { version: 1, holders: [], ports: [] };
}

function readState(dir) {
  try {
    const state = JSON.parse(
      fs.readFileSync(path.join(dir, STATE_FILE), "utf8")
    );
    if (
      state?.version === 1 &&
      Array.isArray(state.holders) &&
      Array.isArray(state.ports)
    )
      return state;
  } catch {
    // Missing or unreadable state starts empty.
  }
  return emptyState();
}

function writeState(dir, state) {
  const temp = path.join(
    dir,
    `${STATE_FILE}.${process.pid}.${randomBytes(4).toString("hex")}`
  );
  fs.writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`, {
    mode: 0o600,
  });
  fs.renameSync(temp, path.join(dir, STATE_FILE));
}

// Runs fn on the pruned state under the mutex and writes the result back.
export function withState(env, fn) {
  const dir = lockDir(env);
  ensureDir(dir);
  const mutex = acquireMutex(dir);
  try {
    const state = readState(dir);
    state.holders = state.holders.filter(pruneHolder);
    state.ports = state.ports.filter(portAlive);
    if (state.waiting) {
      state.waiting = state.waiting.filter((entry) => pidAlive(entry.pid));
      if (state.waiting.length === 0) delete state.waiting;
    }
    const result = fn(state);
    writeState(dir, state);
    return result;
  } finally {
    fs.rmSync(mutex, { recursive: true, force: true });
  }
}

const used = (state) =>
  state.holders.reduce((sum, holder) => sum + (holder.count ?? 1), 0);

export function freeSlots(env = process.env) {
  const total = slotCount(env);
  return withState(env, (state) => Math.max(0, total - used(state)));
}

// ps is the cheap route. Sandboxes that refuse ps (Claude's does) still allow
// lsof, whose -g and -R fields give the same two numbers.
function processInfo(pid) {
  try {
    const output = execFileSync(
      "ps",
      ["-o", "pgid=,ppid=", "-p", String(pid)],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 5000,
      }
    ).trim();
    const [pgid, ppid] = output.split(/\s+/).map(Number);
    if (Number.isInteger(pgid) && Number.isInteger(ppid)) return { pgid, ppid };
    return null;
  } catch (error) {
    if (error.status === 1) return null;
  }
  try {
    const output = execFileSync(
      "lsof",
      ["-a", "-p", String(pid), "-d", "cwd", "-g", "-R", "-FpgR"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 }
    );
    const field = (letter) => {
      const line = output.split("\n").find((entry) => entry[0] === letter);
      return line ? Number(line.slice(1)) : NaN;
    };
    const pgid = field("g");
    const ppid = field("R");
    if (Number.isInteger(pgid) && Number.isInteger(ppid)) return { pgid, ppid };
  } catch {
    // Neither tool can see the process.
  }
  return null;
}

// The process groups of pid and each of its ancestors.
function ancestorGroups(pid) {
  const groups = new Set();
  let current = pid;
  for (let hops = 0; hops < 64 && current > 1; hops++) {
    const info = processInfo(current);
    if (!info) break;
    groups.add(info.pgid);
    current = info.ppid;
  }
  return groups;
}

// Nested reservations sit in their top-level holder's nested list, each
// naming the reservation that lent it weight.
function findReservation(state, token) {
  for (const holder of state.holders) {
    if (holder.token === token) return { holder, reservation: holder };
    const nested = holder.nested?.find((entry) => entry.token === token);
    if (nested) return { holder, reservation: nested };
  }
  return null;
}

function liveReservation(env, token) {
  if (!/^[0-9a-f]{32}$/.test(token ?? "")) return null;
  return withState(env, (state) => {
    const found = findReservation(state, token);
    return found && groupAlive(found.reservation.pgid)
      ? structuredClone(found.reservation)
      : null;
  });
}

// A weight above the total is clamped, so a command can still run on a small
// machine. --exclusive asks for every slot.
function resolveWeight(request, total, note = false) {
  if (request.exclusive) return total;
  if (request.weight <= total) return request.weight;
  if (note)
    process.stderr.write(
      `[heavy-lock] weight ${request.weight} is above the ${total} slots; using ${total}\n`
    );
  return total;
}

// HEAVY_LOCK_TOKEN's reservation must be live, sit in the given process's
// group and hold at least the weight asked for.
export function checkHolder(env, pid, request = { weight: 1 }) {
  const reservation = liveReservation(env, env.HEAVY_LOCK_TOKEN);
  if (!reservation) return false;
  if ((reservation.count ?? 1) < resolveWeight(request, slotCount(env)))
    return false;
  return processInfo(pid)?.pgid === reservation.pgid;
}

// Takes the whole weight at once or nothing, so a waiting claim holds no slot
// and two waiting groups can't deadlock. A refused claim waits in line in
// state.waiting, which holds no slot. A claim may pass an older waiter only
// when the free slots cover both, so smaller claims can't starve an
// exclusive one.
function claim(env, total, token, label, weight) {
  return withState(env, (state) => {
    const waiting = state.waiting ?? [];
    const place = waiting.findIndex((entry) => entry.token === token);
    const ahead = (place === -1 ? waiting : waiting.slice(0, place)).reduce(
      (sum, entry) => sum + entry.weight,
      0
    );
    if (used(state) + ahead + weight > total) {
      if (place === -1)
        state.waiting = [
          ...waiting,
          {
            token,
            pid: process.pid,
            weight,
            label,
            since: new Date().toISOString(),
          },
        ];
      return false;
    }
    if (place !== -1) {
      waiting.splice(place, 1);
      if (waiting.length === 0) delete state.waiting;
    }
    state.holders.push({
      token,
      pgid: null,
      pid: process.pid,
      count: weight,
      label,
      since: new Date().toISOString(),
    });
    return true;
  });
}

// The reservation HEAVY_LOCK_TOKEN names, when it is live and this process
// descends from its group. Anything else is no lease, and the call waits for
// its own slots.
function inheritedReservation(env) {
  const reservation = liveReservation(env, env.HEAVY_LOCK_TOKEN);
  if (!reservation || !ancestorGroups(process.pid).has(reservation.pgid))
    return null;
  return reservation;
}

// Lends weight from the parent reservation to a new nested one. The live
// reservations a parent lent to may hold at most its own count, and a
// grandchild draws on its own parent only, never on the ancestors above it.
function reserveNested(env, parentToken, token, weight, label) {
  return withState(env, (state) => {
    const found = findReservation(state, parentToken);
    if (!found || !groupAlive(found.reservation.pgid))
      return { ok: false, count: 0, free: 0 };
    const nested = (found.holder.nested ??= []);
    const count = found.reservation.count ?? 1;
    const lent = nested
      .filter((entry) => entry.parentToken === parentToken)
      .reduce((sum, entry) => sum + entry.count, 0);
    if (lent + weight > count)
      return { ok: false, count, free: Math.max(0, count - lent) };
    nested.push({
      token,
      parentToken,
      pid: process.pid,
      pgid: null,
      count: weight,
      label,
      since: new Date().toISOString(),
    });
    return { ok: true };
  });
}

function updateReservation(env, token, fields) {
  withState(env, (state) => {
    const found = findReservation(state, token);
    if (found) Object.assign(found.reservation, fields);
  });
}

// A top-level holder whose nested groups still run keeps its slots until
// they die; pruning drops it then.
function release(env, token) {
  try {
    withState(env, (state) => {
      state.holders = state.holders.filter(
        (entry) => entry.token !== token || (entry.nested?.length ?? 0) > 0
      );
      // A nested reservation stays while a descendant it lent to lives.
      for (const holder of state.holders)
        if (holder.nested)
          holder.nested = withAncestors(
            holder.nested,
            (entry) => entry.token !== token
          );
      if (state.waiting) {
        state.waiting = state.waiting.filter((entry) => entry.token !== token);
        if (state.waiting.length === 0) delete state.waiting;
      }
    });
  } catch (error) {
    process.stderr.write(`[heavy-lock] release failed: ${error.message}\n`);
  }
}

const exitStatus = (code, signal) =>
  code ?? 128 + (os.constants.signals[signal] ?? 0);

function stopWait(env) {
  const value = env.HEAVY_LOCK_STOP_MS;
  return /^\d+$/.test(value ?? "") ? Number(value) : STOP_WAIT_MS;
}

// root is the project whose open sdlc run records the wait event. A call
// inside a live lease takes its weight from that lease without waiting, and
// exits 2 when the lease has too little left.
async function run(
  env,
  label,
  command,
  root = process.cwd(),
  request = { weight: 1 }
) {
  const total = slotCount(env);
  const weight = resolveWeight(request, total, true);
  const token = randomBytes(16).toString("hex");
  let state = "waiting";
  let interrupt = null;
  let child = null;
  let waitInv = null;
  let stopping = null;
  // The bounded stop starts with the signal, so a command that ignores it is
  // killed after the wait instead of holding the slot forever.
  const startStop = () => {
    stopping ??= stopGroup(child.pid, stopWait(env));
  };
  const onSignal = (signal) => {
    if (interrupt) return;
    interrupt = signal;
    if (state === "running" && child?.pid) {
      try {
        process.kill(-child.pid, signal);
      } catch {
        // The group is already gone.
      }
      startStop();
    }
  };
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);

  const parent = inheritedReservation(env);
  if (parent) {
    const lease = reserveNested(env, parent.token, token, weight, label);
    if (!lease.ok) {
      process.stderr.write(
        `heavy-lock: nested lease too small (${weight} needed, ${lease.free} of ${lease.count} free in the parent lease)\n`
      );
      return 2;
    }
  }
  const needed = weight === 1 ? "" : `${weight} needed, `;
  let lastNotice = 0;
  while (!parent && !interrupt && !claim(env, total, token, label, weight)) {
    if (Date.now() - lastNotice >= NOTICE_MS) {
      lastNotice = Date.now();
      const free = Math.max(0, total - withState(env, used));
      process.stderr.write(
        `[heavy-lock] waiting for a slot (${needed}${total} total, ${free} free)\n`
      );
      waitInv ??= startEvent(root, {
        source: "heavy-lock",
        step: "wait",
        scope: label,
        tree: false,
      });
    }
    await sleep(POLL_MS);
  }
  if (interrupt) {
    release(env, token);
    if (waitInv) endEvent(root, waitInv, { result: "interrupted" });
    return SIGNAL_CODES[interrupt];
  }
  if (waitInv) endEvent(root, waitInv, { result: "pass" });

  state = "running";
  try {
    const status = await new Promise((resolve) => {
      try {
        child = spawn(command[0], command.slice(1), {
          detached: true,
          stdio: "inherit",
          env: { ...env, HEAVY_LOCK_TOKEN: token },
        });
      } catch (error) {
        process.stderr.write(`[heavy-lock] ${error.message}\n`);
        resolve(127);
        return;
      }
      child.on("error", (error) => {
        process.stderr.write(`[heavy-lock] ${error.message}\n`);
        resolve(127);
      });
      child.on("exit", (code, signal) => resolve(exitStatus(code, signal)));
      if (child.pid) updateReservation(env, token, { pgid: child.pid });
    });
    if (interrupt && child?.pid) {
      startStop();
      await stopping;
      return SIGNAL_CODES[interrupt];
    }
    return status;
  } finally {
    // Processes the command left running in its group still use the slot.
    // The record then outlives this wrapper and is pruned once the group
    // dies, as with a wrapper that was killed.
    if (!child?.pid || !groupAlive(child.pid)) release(env, token);
  }
}

async function stopGroup(pgid, wait = STOP_WAIT_MS) {
  const deadline = Date.now() + wait;
  while (groupAlive(pgid) && Date.now() < deadline) await sleep(100);
  if (groupAlive(pgid)) {
    try {
      process.kill(-pgid, "SIGKILL");
    } catch {
      // Already gone.
    }
    const killDeadline = Date.now() + 5000;
    while (groupAlive(pgid) && Date.now() < killDeadline) await sleep(50);
  }
}

function parsePort(value, name) {
  if (!/^\d+$/.test(value ?? ""))
    throw new UsageError(`${name} must be a port`);
  const port = Number(value);
  if (port < 1 || port > 65535) throw new UsageError(`${name} must be a port`);
  return port;
}

function parsePid(value) {
  if (!/^[1-9]\d*$/.test(value ?? ""))
    throw new UsageError("--holder and --pid take a process id");
  return Number(value);
}

const overlaps = (record, start, width) =>
  record.port < start + width && start < record.port + (record.width ?? 1);

// Reserves the first port P in the range whose P..P+width-1 are unreserved
// and have no listener, or exactly --port. Returns P, or null.
export function reservePort(
  env,
  { start, end, width = 1, port, holderPid, label = null }
) {
  const { findFreePort } = createRequire(import.meta.url)(
    "../dev/runtime-servers.cjs"
  );
  const listenerFree = (candidate) => {
    try {
      return findFreePort(candidate, candidate) === candidate;
    } catch (error) {
      if (/^No free port/.test(error.message)) return false;
      throw error;
    }
  };
  const candidates =
    port === undefined
      ? Array.from({ length: end - start - width + 2 }, (_, i) => start + i)
      : [port];
  return withState(env, (state) => {
    for (const candidate of candidates) {
      if (candidate + width - 1 > 65535) continue;
      if (state.ports.some((record) => overlaps(record, candidate, width)))
        continue;
      let free = true;
      for (let offset = 0; offset < width && free; offset++)
        free = listenerFree(candidate + offset);
      if (!free) continue;
      state.ports.push({
        port: candidate,
        width,
        holderPid,
        label,
        since: new Date().toISOString(),
      });
      return candidate;
    }
    return null;
  });
}

export function releasePort(env, port, holderPid) {
  return withState(env, (state) => {
    const before = state.ports.length;
    state.ports = state.ports.filter(
      (record) => !(record.port === port && record.holderPid === holderPid)
    );
    return before !== state.ports.length;
  });
}

// Samples the machine load, and while it is above the CPU count polls every
// poll ms until it drops or wait ms have passed. onWait runs once, with the
// first loaded sample. Returns the last sample and whether it was loaded.
export async function waitForLoad({
  sample = machineLoad,
  now = () => performance.now(),
  sleep: pause = sleep,
  poll = LOAD_POLL_MS,
  wait = LOAD_WAIT_MS,
  onWait = () => {},
} = {}) {
  const start = now();
  let current = sample();
  if (!underLoad(current)) return { ...current, loaded: false };
  onWait(current);
  while (now() - start < wait) {
    await pause(poll);
    current = sample();
    if (!underLoad(current)) return { ...current, loaded: false };
  }
  return { ...current, loaded: true };
}

// load prints `load <load1> <cpus>` and exits 0 when quiet or 3 when loaded.
// With --wait it waits for the load to drop first, and SIGINT or SIGTERM
// during the wait exits at once with 130 or 143.
async function loadCommand(wait) {
  if (!wait) {
    const current = machineLoad();
    process.stdout.write(`load ${current.load1.toFixed(2)} ${current.cpus}\n`);
    return underLoad(current) ? 3 : 0;
  }
  const handlers = Object.entries(SIGNAL_CODES).map(([signal, code]) => {
    const handler = () => process.exit(code);
    process.on(signal, handler);
    return [signal, handler];
  });
  try {
    const result = await waitForLoad({
      onWait: (current) =>
        process.stderr.write(
          `heavy-lock: load ${current.load1.toFixed(2)} above ${current.cpus} CPUs: waiting up to ${LOAD_WAIT_MS / 1000} s for it to drop\n`
        ),
    });
    process.stdout.write(`load ${result.load1.toFixed(2)} ${result.cpus}\n`);
    return result.loaded ? 3 : 0;
  } finally {
    for (const [signal, handler] of handlers) process.off(signal, handler);
  }
}

// Flags in booleans take no value.
function parseOptions(args, allowed, booleans = []) {
  const flags = {};
  const positional = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const name = arg.slice(2);
    if (booleans.includes(name)) {
      flags[name] = true;
      continue;
    }
    if (!allowed.includes(name)) throw new UsageError(`unknown flag ${arg}`);
    const value = args[++index];
    if (value === undefined) throw new UsageError(`${arg} needs a value`);
    flags[name] = value;
  }
  return { flags, positional };
}

function parseRequest(flags) {
  if (flags.exclusive && flags.weight !== undefined)
    throw new UsageError("use --weight or --exclusive, not both");
  if (flags.weight === undefined)
    return { weight: 1, exclusive: Boolean(flags.exclusive) };
  if (
    !/^[1-9]\d*$/.test(flags.weight) ||
    !Number.isSafeInteger(Number(flags.weight))
  )
    throw new UsageError("--weight must be a positive integer");
  return { weight: Number(flags.weight), exclusive: false };
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const [command, ...rest] = argv;
  try {
    if (command === "run") {
      const split = rest.indexOf("--");
      if (split === -1 || split === rest.length - 1)
        throw new UsageError("run needs -- <command...>");
      const { flags, positional } = parseOptions(
        rest.slice(0, split),
        ["label", "root", "weight"],
        ["exclusive"]
      );
      if (positional.length)
        throw new UsageError(
          "run takes --label, --root, --weight and --exclusive only"
        );
      const request = parseRequest(flags);
      slotCount(env);
      return await run(
        env,
        flags.label ?? null,
        rest.slice(split + 1),
        path.resolve(flags.root ?? "."),
        request
      );
    }
    if (command === "check") {
      const { flags, positional } = parseOptions(
        rest,
        ["pid", "weight"],
        ["exclusive"]
      );
      if (positional.length)
        throw new UsageError(
          "check takes --pid, --weight and --exclusive only"
        );
      const request = parseRequest(flags);
      return checkHolder(env, parsePid(flags.pid), request) ? 0 : 1;
    }
    if (command === "free") {
      if (rest.length) throw new UsageError("free takes no arguments");
      process.stdout.write(`${freeSlots(env)}\n`);
      return 0;
    }
    if (command === "load") {
      const { flags, positional } = parseOptions(rest, [], ["wait"]);
      if (positional.length) throw new UsageError("load takes --wait only");
      return await loadCommand(Boolean(flags.wait));
    }
    if (command === "status") {
      if (rest.length) throw new UsageError("status takes no arguments");
      const state = withState(env, (current) => structuredClone(current));
      process.stdout.write(`${JSON.stringify(state, null, 2)}\n`);
      return 0;
    }
    if (command === "reserve-port") {
      const { flags, positional } = parseOptions(rest, [
        "range",
        "width",
        "port",
        "holder",
        "label",
      ]);
      if (positional.length)
        throw new UsageError("reserve-port takes flags only");
      if (flags.width !== undefined && !/^[1-9]\d*$/.test(flags.width))
        throw new UsageError("--width must be a positive integer");
      const width = flags.width === undefined ? 1 : Number(flags.width);
      const holderPid = parsePid(flags.holder);
      let start;
      let end;
      let port;
      if (flags.port !== undefined) port = parsePort(flags.port, "--port");
      else {
        const match = /^(\d+)-(\d+)$/.exec(flags.range ?? "");
        if (!match)
          throw new UsageError("reserve-port needs --range A-B or --port P");
        start = parsePort(match[1], "--range");
        end = parsePort(match[2], "--range");
        if (start > end || end - start + 1 < width)
          throw new UsageError("--range is smaller than --width");
      }
      const reserved = reservePort(env, {
        start,
        end,
        width,
        port,
        holderPid,
        label: flags.label ?? null,
      });
      if (reserved === null) {
        process.stderr.write(
          `[heavy-lock] no free port ${port ?? `in ${start}-${end}`}\n`
        );
        return 1;
      }
      process.stdout.write(`${reserved}\n`);
      return 0;
    }
    if (command === "release-port") {
      const { flags, positional } = parseOptions(rest, ["holder"]);
      if (positional.length !== 1)
        throw new UsageError("release-port needs one port");
      releasePort(
        env,
        parsePort(positional[0], "port"),
        parsePid(flags.holder)
      );
      return 0;
    }
    throw new UsageError(command ? `unknown command ${command}` : "no command");
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write(`heavy-lock: ${error.message}\n${USAGE}\n`);
      return 2;
    }
    process.stderr.write(`heavy-lock: ${error.message}\n`);
    return 1;
  }
}

function isMain() {
  try {
    return (
      fs.realpathSync(process.argv[1]) ===
      fs.realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}

if (isMain()) process.exitCode = await main();
