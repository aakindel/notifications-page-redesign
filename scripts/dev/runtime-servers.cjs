// runtime-servers-managed: 1

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const process = require("node:process");
const { setTimeout } = require("node:timers");
const { URL } = require("node:url");

const ranges = {
  dev: [3000, 3010],
  agent: [3100, 3110],
  e2e: [3120, 3130],
};

function validateOrigin(value, role) {
  const range = ranges[role];
  const match = /^http:\/\/127\.0\.0\.1:([1-9]\d*)\/?$/.exec(value ?? "");
  if (
    !range ||
    !match ||
    Number(match[1]) < range[0] ||
    Number(match[1]) > range[1]
  )
    throw new Error(
      `Invalid ${role} verification URL: ${value}. Use the isolated loopback port range.`
    );
  return new URL(value).origin;
}

const isPositiveInteger = (value) => Number.isInteger(value) && value > 0;

// A clone record names its backend: a PID and two ports, distinct from each
// other and from the Next port.
function hasCloneBackend(owner) {
  const ports = [owner.port, owner.backendPort, owner.siteProxyPort];
  return (
    owner.convexMode === "clone" &&
    isPositiveInteger(owner.backendPid) &&
    ports.every((port) => isPositiveInteger(port) && port <= 65535) &&
    new Set(ports).size === ports.length
  );
}

// Only recovery accepts the startup form: a clone wrapper writes it when the
// backend starts, before Next has a PID (`childPid: null`).
function isAgentOwner(owner, root, range, { startup = false } = {}) {
  return (
    owner?.root === root &&
    Number.isInteger(owner.port) &&
    owner.port >= range[0] &&
    owner.port <= range[1] &&
    isPositiveInteger(owner.wrapperPid) &&
    (isPositiveInteger(owner.childPid) ||
      (startup && owner.childPid === null && hasCloneBackend(owner))) &&
    /^[a-f0-9]{64}$/.test(owner.token ?? "")
  );
}

function readAgentOwner(rootDir = process.cwd(), range = ranges.agent) {
  const root = fs.realpathSync(rootDir);
  const file = path.join(root, "zlocal/.agent-owner.json");
  if (!fs.existsSync(file))
    throw new Error(
      "Start pnpm dev:agent first; its ownership record is missing."
    );
  const owner = JSON.parse(fs.readFileSync(file, "utf8"));
  // A clone startup record is refused too, but its cause is the start, not the checkout or port.
  if (
    owner?.childPid === null &&
    isAgentOwner(owner, root, range, { startup: true })
  )
    throw new Error(
      "The agent server is still starting: its record has no Next PID yet. Retry once pnpm dev:agent is ready. Nothing was stopped."
    );
  if (!isAgentOwner(owner, root, range))
    throw new Error(
      "Ownership record does not match this checkout or an exact port in the agent range. Nothing was stopped."
    );
  return owner;
}

function readAgentBaseURL(rootDir = process.cwd()) {
  return `http://127.0.0.1:${readAgentOwner(rootDir).port}`;
}

function commandOutput(command, args) {
  try {
    return execFileSync(command, args, {
      encoding: "utf8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    if (error.status === 1 && !String(error.stderr ?? "").trim()) return "";
    throw new Error(
      `Cannot inspect server ownership using ${command}. Leave processes and locks intact.`,
      { cause: error }
    );
  }
}

function inspectListeners(port) {
  const output = commandOutput("lsof", [
    "-nP",
    port === undefined ? "-iTCP" : `-iTCP:${port}`,
    "-sTCP:LISTEN",
    "-t",
  ]);
  return [...new Set(output.trim().split(/\s+/).filter(Boolean))].map((pid) => {
    const cwd = commandOutput("lsof", [
      "-a",
      "-nP",
      "-p",
      pid,
      "-d",
      "cwd",
      "-Fn",
    ])
      .split("\n")
      .find((line) => line.startsWith("n"))
      ?.slice(1);
    if (!cwd)
      throw new Error(
        `Cannot identify listener ${pid}; leave its processes and locks intact.`
      );
    const command = commandOutput("ps", [
      "-ww",
      "-p",
      pid,
      "-o",
      "command=",
    ]).trim();
    if (!command)
      throw new Error(
        `Cannot identify listener ${pid}; leave its processes and locks intact.`
      );
    return { pid: Number(pid), root: fs.realpathSync(cwd), command };
  });
}

function findOwnedDevPort(
  rootDir = process.cwd(),
  { start = 3000, end = 3010, inspect = inspectListeners } = {}
) {
  const root = fs.realpathSync(rootDir);
  const matches = [];
  for (let port = start; port <= end; port++) {
    if (
      inspect(port).some(
        (listener) =>
          listener.root === root &&
          /(?:next-server|(?:^|[ /])next(?:\.js)?\s+dev)/.test(listener.command)
      )
    )
      matches.push(port);
  }
  if (matches.length > 1)
    throw new Error(
      "Multiple dev servers match this checkout. Inspect them before continuing."
    );
  return matches[0] ?? null;
}

function assertNoNextProcess(
  rootDir = process.cwd(),
  {
    list = () =>
      commandOutput("pgrep", [
        "-f",
        "next-server|(^|[ /])next(\\.js)?[[:space:]]+dev|(^|[ /])(ba)?sh[[:space:]]+([^ ]*/)?scripts/(dev/agent-dev|verification/(e2e-run|e2e-web-server)|agent-dev|e2e-run|e2e-web-server)\\.sh",
      ]),
    cwd = (pid) =>
      commandOutput("lsof", ["-a", "-nP", "-p", pid, "-d", "cwd", "-Fn"])
        .split("\n")
        .find((line) => line.startsWith("n"))
        ?.slice(1),
  } = {}
) {
  const root = fs.realpathSync(rootDir);
  for (const pid of list().trim().split(/\s+/).filter(Boolean)) {
    const directory = cwd(pid);
    if (!directory)
      throw new Error(
        `Cannot identify Next process ${pid}; leave build locks intact.`
      );
    const processRoot = fs.realpathSync(directory);
    if (processRoot === root || processRoot.startsWith(`${root}${path.sep}`))
      throw new Error(
        "A Next process still owns this checkout. Leave its build lock intact."
      );
  }
}

function assertNoProjectServers(
  rootDir,
  { inspect = inspectListeners, assertNoNext = assertNoNextProcess } = {}
) {
  const root = fs.realpathSync(rootDir);
  for (const file of [
    "zlocal/.agent-owner.json",
    "zlocal/.agent-start.lock",
    "zlocal/.agent-recover.lock",
    ".next/dev/lock",
    ".next-agent/dev/lock",
    ...e2eLockFiles(root),
  ]) {
    if (fs.existsSync(path.join(root, file)))
      throw new Error(
        "Stop this worktree's servers or inspect its retained ownership/build locks before cleanup. No process was killed."
      );
  }
  // Include backend listeners and processes in checkout-local subdirectories.
  // A wrapper may die during backend startup, before Next creates a build lock.
  if (
    inspect().some(
      (listener) =>
        listener.root === root || listener.root.startsWith(`${root}${path.sep}`)
    )
  )
    throw new Error(
      "Stop this worktree's live servers before cleanup. No process was killed."
    );
  assertNoNext(root);
}

// Permission errors and recycled PIDs count as alive, so recovery errs toward
// keeping records.
function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== "ESRCH";
  }
}

function clearStaleAgentRecords(
  rootDir,
  {
    range = ranges.agent,
    holdingStartLock = false,
    convex = false,
    isAlive = isProcessAlive,
    isPortFree = (port) =>
      !commandOutput("lsof", [
        "-nP",
        `-iTCP:${port}`,
        "-sTCP:LISTEN",
        "-t",
      ]).trim(),
  } = {}
) {
  const root = fs.realpathSync(rootDir);
  const owner = "zlocal/.agent-owner.json";
  const startLock = "zlocal/.agent-start.lock";
  const startPid = `${startLock}/pid`;
  const nextLock = ".next-agent/dev/lock";
  const recoverLock = path.join(root, "zlocal/.agent-recover.lock");
  const at = (file) => path.join(root, file);
  const refuse = (reason, cause) => {
    throw new Error(`${reason} Records retained; nothing was deleted.`, {
      cause,
    });
  };
  try {
    fs.mkdirSync(recoverLock);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    throw new Error(
      "Another agent start is clearing stale records (zlocal/.agent-recover.lock). Retry shortly; remove that folder only if no pnpm dev:agent is starting.",
      { cause: error }
    );
  }
  // Content and file identity, so a record rewritten or replaced during the
  // checks below is caught before anything is removed.
  const snapshot = (file) => {
    if (!fs.existsSync(at(file))) return null;
    try {
      const { dev, ino } = fs.statSync(at(file));
      return { dev, ino, content: fs.readFileSync(at(file), "utf8") };
    } catch (error) {
      refuse(`${file} is unreadable.`, error);
    }
  };
  try {
    const records = {
      [owner]: snapshot(owner),
      [nextLock]: snapshot(nextLock),
    };
    let record;
    if (records[owner]) {
      try {
        record = JSON.parse(records[owner].content);
      } catch (error) {
        refuse(`${owner} is unreadable.`, error);
      }
      if (!isAgentOwner(record, root, range, { startup: true }))
        refuse(`${owner} is unreadable.`);
    }
    let lock;
    if (records[nextLock]) {
      try {
        lock = JSON.parse(records[nextLock].content);
      } catch (error) {
        refuse(`${nextLock} is unreadable.`, error);
      }
      if (
        !Number.isInteger(lock?.pid) ||
        lock.pid <= 0 ||
        !Number.isInteger(lock.port) ||
        lock.port < 1 ||
        lock.port > 65535
      )
        refuse(`${nextLock} is unreadable.`);
    }
    const clearStartLock = !holdingStartLock && fs.existsSync(at(startLock));
    // The PID read at inspection; a wrapper may write its PID into an empty
    // start lock while the checks below run.
    let deadStartPid;
    if (clearStartLock) {
      if (!record) refuse("The agent startup lock has no ownership record.");
      if (fs.existsSync(at(startPid))) {
        const content = fs.readFileSync(at(startPid), "utf8").trim();
        if (!/^[1-9]\d*$/.test(content)) refuse(`${startPid} is unreadable.`);
        if (isAlive(Number(content)))
          refuse(
            `Recorded process ${content} is still running or cannot be inspected.`
          );
        deadStartPid = content;
      }
    }
    // A clone record without its backend's PID and both ports cannot prove
    // that backend dead.
    if (
      convex &&
      !["reuse", "live"].includes(record?.convexMode) &&
      !hasCloneBackend(record ?? {})
    )
      refuse(
        "The records may belong to a Convex clone backend that is still running; inspect it before starting another."
      );
    for (const pid of [
      record?.wrapperPid,
      record?.childPid,
      record?.backendPid,
      lock?.pid,
    ]) {
      if (pid !== undefined && pid !== null && isAlive(pid))
        refuse(
          `Recorded process ${pid} is still running or cannot be inspected.`
        );
    }
    for (const port of [
      record?.port,
      record?.backendPort,
      record?.siteProxyPort,
      lock?.port,
    ]) {
      if (port === undefined) continue;
      let free;
      try {
        free = isPortFree(port);
      } catch (error) {
        refuse(`Cannot check whether port ${port} has a listener.`, error);
      }
      if (!free) refuse(`Port ${port} still has a listener.`);
    }
    // A new wrapper or Next server may have rewritten, replaced or created a
    // record while the checks above ran.
    for (const [file, before] of Object.entries(records)) {
      let current;
      try {
        current = snapshot(file);
      } catch (error) {
        refuse(`${file} changed while it was being cleared.`, error);
      }
      if (
        current?.dev !== before?.dev ||
        current?.ino !== before?.ino ||
        current?.content !== before?.content
      )
        refuse(`${file} changed while it was being cleared.`);
    }
    const cleared = [];
    if (clearStartLock) {
      // Without a PID read at inspection, rmdir alone fails with ENOTEMPTY
      // when a wrapper has written its PID since.
      if (deadStartPid !== undefined) {
        let content;
        try {
          content = fs.readFileSync(at(startPid), "utf8").trim();
        } catch (error) {
          refuse(`${startLock} changed while it was being cleared.`, error);
        }
        if (content !== deadStartPid)
          refuse(`${startLock} changed while it was being cleared.`);
        fs.rmSync(at(startPid));
      }
      try {
        fs.rmdirSync(at(startLock));
      } catch (error) {
        if (deadStartPid === undefined)
          refuse(`${startLock} changed while it was being cleared.`, error);
        throw new Error(
          `${startLock} changed while it was being cleared. Its dead wrapper's PID file was removed; the other records were retained.`,
          { cause: error }
        );
      }
      cleared.push(startLock);
    }
    for (const [file, before] of Object.entries(records)) {
      if (!before) continue;
      fs.rmSync(at(file));
      cleared.push(file);
    }
    return cleared;
  } finally {
    fs.rmdirSync(recoverLock);
  }
}

// A single E2E stack builds in .next-e2e. A sharded run gives each shard its
// own .next-e2e/shard-<i>, because Next keeps one lock per build dir.
const e2eDistDir = ".next-e2e";
const e2eShardDistDir = /^\.next-e2e\/shard-[1-4]$/;

// The single-stack lock path, plus the lock of every shard build dir present.
function e2eLockFiles(rootDir = process.cwd()) {
  const root = fs.realpathSync(rootDir);
  let names = [];
  try {
    names = fs.readdirSync(path.join(root, e2eDistDir));
  } catch (error) {
    if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
  }
  const shards = names
    .filter((name) => /^shard-[1-9]\d*$/.test(name))
    .sort((a, b) => Number(a.slice(6)) - Number(b.slice(6)))
    .map((name) => `${e2eDistDir}/${name}/dev/lock`)
    .filter((file) => fs.existsSync(path.join(root, file)));
  return [`${e2eDistDir}/dev/lock`, ...shards];
}

// Next deletes its lock only on a clean exit, so a killed E2E server leaves one
// behind. Clear it only when its recorded PID is dead and its port is free.
function clearStaleE2eLock(
  rootDir,
  {
    distDir = e2eDistDir,
    isAlive = isProcessAlive,
    isPortFree = (port) =>
      !commandOutput("lsof", [
        "-nP",
        `-iTCP:${port}`,
        "-sTCP:LISTEN",
        "-t",
      ]).trim(),
  } = {}
) {
  if (distDir !== e2eDistDir && !e2eShardDistDir.test(distDir ?? ""))
    throw new Error(
      `Invalid E2E build dir: ${distDir}. Use ${e2eDistDir} or ${e2eDistDir}/shard-<1-4>.`
    );
  const root = fs.realpathSync(rootDir);
  const file = `${distDir}/dev/lock`;
  const at = path.join(root, file);
  const refuse = (reason, cause) => {
    throw new Error(`${reason} The lock was retained.`, { cause });
  };
  if (!fs.existsSync(at)) return [];
  let content;
  let lock;
  try {
    content = fs.readFileSync(at, "utf8");
    lock = JSON.parse(content);
  } catch (error) {
    refuse(`${file} is unreadable.`, error);
  }
  if (
    !Number.isInteger(lock?.pid) ||
    lock.pid <= 0 ||
    !Number.isInteger(lock.port) ||
    lock.port < 1 ||
    lock.port > 65535
  )
    refuse(`${file} is unreadable.`);
  if (isAlive(lock.pid))
    refuse(
      `Recorded process ${lock.pid} is still running or cannot be inspected.`
    );
  let free;
  try {
    free = isPortFree(lock.port);
  } catch (error) {
    refuse(`Cannot check whether port ${lock.port} has a listener.`, error);
  }
  if (!free) refuse(`Port ${lock.port} still has a listener.`);
  // A new server may have replaced the lock while the checks above ran.
  let current;
  try {
    current = fs.readFileSync(at, "utf8");
  } catch (error) {
    refuse(`${file} changed while it was being cleared.`, error);
  }
  if (current !== content)
    refuse(`${file} changed while it was being cleared.`);
  fs.rmSync(at);
  return [file];
}

function findFreePort(start, end) {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 1 ||
    end > 65535 ||
    start > end
  )
    throw new Error("Invalid port range.");
  for (let port = start; port <= end; port++) {
    if (
      !commandOutput("lsof", [
        "-nP",
        `-iTCP:${port}`,
        "-sTCP:LISTEN",
        "-t",
      ]).trim()
    )
      return port;
  }
  throw new Error(`No free port in range ${start}-${end}`);
}

function readE2eEnvironment(rootDir = process.cwd(), env = process.env) {
  const root = fs.realpathSync(rootDir);
  if (
    env.E2E_ROOT !== root ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(
      env.E2E_RUN_ID ?? ""
    ) ||
    !/^[1-9]\d*$/.test(env.E2E_LAUNCHER_PID ?? "")
  )
    throw new Error(
      "E2E requires its parent launcher. Use pnpm test:e2e with your test selections and flags."
    );
  const baseURL = validateOrigin(env.E2E_BASE_URL, "e2e");
  const result = {
    root,
    baseURL,
    runId: env.E2E_RUN_ID,
    launcherPid: Number(env.E2E_LAUNCHER_PID),
  };
  if (env.E2E_CONVEX_URL || env.E2E_CONVEX_SITE_URL) {
    const cloud = /^http:\/\/127\.0\.0\.1:([1-9]\d*)$/.exec(env.E2E_CONVEX_URL);
    const site = /^http:\/\/127\.0\.0\.1:([1-9]\d*)$/.exec(
      env.E2E_CONVEX_SITE_URL ?? ""
    );
    if (
      !cloud ||
      !site ||
      Number(cloud[1]) < 3220 ||
      Number(cloud[1]) > 3268 ||
      Number(site[1]) !== Number(cloud[1]) + 1
    )
      throw new Error("Refusing a non-isolated E2E Convex endpoint pair.");
    result.convexUrl = env.E2E_CONVEX_URL;
    result.convexSiteUrl = env.E2E_CONVEX_SITE_URL;
  }
  return result;
}

async function waitForE2e(
  rootDir,
  childPid,
  { fetch = globalThis.fetch, timeout = 180000, reportStage = () => {} } = {}
) {
  const expected = readE2eEnvironment(rootDir);
  reportStage("server-start");
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      process.kill(childPid, 0);
    } catch (error) {
      throw new Error(
        "The E2E server exited before readiness. Check its startup output.",
        { cause: error }
      );
    }
    try {
      const response = await fetch(
        `${expected.baseURL}/api/verification-health`,
        { redirect: "error", signal: globalThis.AbortSignal.timeout(2000) }
      );
      if (response.ok) {
        const identity = await response.json();
        if (
          identity.root !== expected.root ||
          identity.role !== "e2e" ||
          identity.runId !== expected.runId
        )
          throw new Error(
            "E2E startup reached another checkout, role, or run."
          );
        reportStage("next-ready");
        return;
      }
    } catch (error) {
      if (
        error.message === "E2E startup reached another checkout, role, or run."
      )
        throw error;
      if (error.cause?.code === "EPERM" || error.cause?.code === "EACCES") {
        const failure = new Error(
          `E2E readiness request failed: ${error.cause.code}`,
          { cause: error }
        );
        reportStage("server-start", failure);
        throw failure;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(
    "E2E server did not become ready before the startup deadline."
  );
}

module.exports = {
  ranges,
  validateOrigin,
  readAgentOwner,
  readAgentBaseURL,
  inspectListeners,
  findOwnedDevPort,
  assertNoNextProcess,
  assertNoProjectServers,
  isProcessAlive,
  clearStaleAgentRecords,
  e2eLockFiles,
  clearStaleE2eLock,
  findFreePort,
  readE2eEnvironment,
  waitForE2e,
};
