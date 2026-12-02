#!/usr/bin/env node
// Shared sdlc run helpers: the open-run lookup, the run base, the working-tree
// hash, cache keys and the timing event writer. Project scripts copy this file
// from add-agent-isolation; agent-sdlc skill scripts import the template by
// relative path. It uses Node built-ins and git only.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CLOCK_DIR = "zlocal/artifacts/agent-sdlc";
export const RUNS_DIR = `${CLOCK_DIR}/runs`;
export const WORK_DIR = `${CLOCK_DIR}/work`;
// The ID shape only. sdlc-clock.mjs and its pinned copies keep the full date
// check.
const ID_PATTERN = /^\d{8}-\d{6}-[0-9a-f]{4}$/;
const INV_PATTERN = /^[0-9a-f]{8}$/;
const SHA_PATTERN = /^[0-9a-f]{40}$/;
// commandId and inputIdentity are SHA-256 hex digests.
const IDENTITY_PATTERN = /^[0-9a-f]{64}$/;
const TIMING_FILE = "timing.jsonl";
// Inherited from a git hook, these would point git at another index or repo.
const GIT_ENV_KEYS = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"];
const USAGE = [
  "Usage: node sdlc-timing.mjs <command> [--root DIR]",
  "  start --source S --step S [--scope S] [--parent ID] [--no-tree]",
  "  end <inv> --result R [--tests N] [--outcomes-file FILE]",
  "  tree",
  "  base [--run ID]",
].join("\n");

export const isRunId = (id) => typeof id === "string" && ID_PATTERN.test(id);

function gitEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of GIT_ENV_KEYS) delete env[key];
  return { ...env, ...extra };
}

// Returns stdout untouched, for NUL-delimited listings whose names may start
// or end with a space, or null when git fails.
function gitRaw(root, args, env = gitEnv(), input) {
  try {
    return execFileSync("git", ["-C", root, ...args], {
      encoding: "utf8",
      env,
      input,
      maxBuffer: 64 * 1024 * 1024,
      stdio: [input === undefined ? "ignore" : "pipe", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

// Returns trimmed stdout, or null when git fails.
function git(root, args, env, input) {
  const output = gitRaw(root, args, env, input);
  return output === null ? null : output.trim();
}

function gitOrThrow(root, args, env) {
  const output = git(root, args, env);
  if (output === null) throw new Error(`git ${args[0]} failed`);
  return output;
}

// agent-sdlc/ and runs/ count only as real folders. A symlink or a file in
// either place means no run is open, so nothing outside the folder is read.
function unsafeDir(root, rels) {
  for (const rel of rels) {
    try {
      if (!fs.lstatSync(path.join(root, rel)).isDirectory()) return true;
    } catch (error) {
      if (error.code !== "ENOENT") return true;
    }
  }
  return false;
}

function isRegularFile(file) {
  try {
    return fs.lstatSync(file).isFile();
  } catch {
    return false;
  }
}

// Regular files with a valid ID name, sorted. Symlinks, folders and other
// names are ignored.
export function openRuns(root) {
  if (unsafeDir(root, [CLOCK_DIR, RUNS_DIR])) return [];
  let entries;
  try {
    entries = fs.readdirSync(path.join(root, RUNS_DIR), {
      withFileTypes: true,
    });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isFile() && isRunId(entry.name))
    .map((entry) => entry.name)
    .sort();
}

// SDLC_RUN_ID wins when it names a marker. Otherwise the only marker is the
// run. Zero markers, or several with no selector, give null: this never
// guesses.
export function openRun(root, env = process.env) {
  const runs = openRuns(root);
  const wanted = env?.SDLC_RUN_ID;
  const id =
    isRunId(wanted) && runs.includes(wanted)
      ? wanted
      : runs.length === 1
        ? runs[0]
        : null;
  return id ? { id, work: path.join(WORK_DIR, id) } : null;
}

// The `base <sha>` line of a marker, when it names a commit. Never inferred.
export function runBase(root, id) {
  if (!isRunId(id) || unsafeDir(root, [CLOCK_DIR, RUNS_DIR])) return null;
  const marker = path.join(root, RUNS_DIR, id);
  if (!isRegularFile(marker)) return null;
  let text;
  try {
    text = fs.readFileSync(marker, "utf8");
  } catch {
    return null;
  }
  for (const line of text.split("\n")) {
    const match = /^base ([0-9a-f]{40})$/.exec(line.trim());
    if (!match) continue;
    return git(root, ["cat-file", "-t", match[1]]) === "commit"
      ? match[1]
      : null;
  }
  return null;
}

const PRIVATE_LIST = ".agents/private-paths.json";
// The fsmonitor bits a copied index carries belong to the real index's
// daemon session, so every stat is checked instead.
const NO_FSMONITOR = ["-c", "core.fsmonitor=false"];

// A test for zprivate/ and each .agents/private-paths.json entry: the path
// itself, a path inside it, or a match of the glob or the glob's folder. An
// unreadable list leaves zprivate/ only.
function privateMatcher(root) {
  let listed = [];
  try {
    const json = JSON.parse(
      fs.readFileSync(path.join(root, PRIVATE_LIST), "utf8")
    );
    if (Array.isArray(json?.paths)) listed = json.paths;
  } catch {
    // No list.
  }
  const entries = [
    "zprivate",
    ...listed
      .filter(
        (item) =>
          typeof item === "string" &&
          item.trim() === item &&
          item !== "" &&
          !item.startsWith("/") &&
          !item.split("/").includes("..")
      )
      .map((item) => item.replace(/\/+$/, ""))
      .filter(Boolean),
  ];
  return (rel) => {
    const clean = rel.replace(/\/+$/, "");
    return entries.some(
      (item) =>
        clean === item ||
        clean.startsWith(`${item}/`) ||
        path.matchesGlob(clean, item) ||
        path.matchesGlob(clean, `${item}/**`)
    );
  };
}

const entries = (listing) => listing.split("\0").filter(Boolean);

// Seeds the temporary index with a copy of the real one, so staging rehashes
// only files whose stat changed. The copy's mtime is the real index's floored
// to the second, so an entry written in that second still reads as racily
// clean and is rehashed. False when there is no index to copy, or when an
// entry outside the private paths is skip-worktree or assume-unchanged,
// which staging would leave stale.
function seedIndex(root, file, env, isPrivate) {
  const real = git(root, ["rev-parse", "--git-path", "index"]);
  if (!real) return false;
  try {
    const source = path.resolve(root, real);
    const stat = fs.statSync(source);
    if (!stat.isFile()) return false;
    fs.copyFileSync(source, file);
    const seconds = Math.floor(stat.mtimeMs / 1000);
    fs.utimesSync(file, seconds, seconds);
  } catch {
    return false;
  }
  const listing = gitRaw(root, ["ls-files", "-v", "-z"], env);
  if (listing === null) return false;
  return !entries(listing).some(
    (entry) =>
      (/^[a-z]/.test(entry) || entry.startsWith("S ")) &&
      !isPrivate(entry.slice(2))
  );
}

// Stages the working tree into the temporary index and writes its tree:
// every tracked change, then every untracked, non-ignored file outside the
// private paths, so an untracked private file is never hashed. Tracked
// private files update like any other. Null when a git step fails.
function indexTree(root, env, isPrivate) {
  if (git(root, [...NO_FSMONITOR, "add", "-u"], env) === null) return null;
  const others = gitRaw(
    root,
    [...NO_FSMONITOR, "ls-files", "-z", "--others", "--exclude-standard"],
    env
  );
  if (others === null) return null;
  const added = entries(others).filter((rel) => !isPrivate(rel));
  if (
    added.length &&
    git(
      root,
      [
        "--literal-pathspecs",
        ...NO_FSMONITOR,
        "add",
        "--pathspec-from-file=-",
        "--pathspec-file-nul",
      ],
      env,
      `${added.join("\0")}\0`
    ) === null
  )
    return null;
  return git(root, ["write-tree"], env);
}

// The tree of the working tree: HEAD plus every tracked and untracked,
// non-ignored change except untracked private files, written through a
// temporary index so the real index, HEAD and refs stay untouched. Null when
// root is not a repository's top level, so a fixture nested in a checkout
// never hashes the checkout.
export function treeHash(root) {
  let temp;
  try {
    const real = fs.realpathSync(root);
    const top = git(root, ["rev-parse", "--show-toplevel"]);
    if (!top || fs.realpathSync(top) !== real) return null;
    temp = fs.mkdtempSync(path.join(os.tmpdir(), "sdlc-tree-"));
    const index = path.join(temp, "index");
    const env = gitEnv({ GIT_INDEX_FILE: index });
    const isPrivate = privateMatcher(root);
    let tree = seedIndex(root, index, env, isPrivate)
      ? indexTree(root, env, isPrivate)
      : null;
    if (!tree) {
      // No usable index: start from HEAD, which rehashes every file.
      fs.rmSync(index, { force: true });
      const head = git(root, ["rev-parse", "--verify", "-q", "HEAD^{commit}"]);
      gitOrThrow(
        root,
        head ? ["read-tree", head] : ["read-tree", "--empty"],
        env
      );
      tree = indexTree(root, env, isPrivate);
    }
    return tree && SHA_PATTERN.test(tree) ? tree : null;
  } catch {
    return null;
  } finally {
    if (temp) fs.rmSync(temp, { recursive: true, force: true });
  }
}

const INSTALL_FILES = [
  "node_modules/.pnpm/lock.yaml",
  "node_modules/.modules.yaml",
];

// A suite's cache key: the suite name, the working-tree hash and the installed
// dependency records, which are gitignored and so outside the tree. A caller
// that already hashed the tree passes it as options.tree; a given value that
// is not a 40-hex tree gives null. Without the option the tree is hashed here.
export function cacheKey(root, suite, options = {}) {
  const tree = Object.hasOwn(options ?? {}, "tree")
    ? typeof options.tree === "string" && SHA_PATTERN.test(options.tree)
      ? options.tree
      : null
    : treeHash(root);
  if (!tree) return null;
  const hash = createHash("sha256");
  hash.update(`suite\0${suite}\0tree\0${tree}\0`);
  for (const rel of INSTALL_FILES) {
    let bytes = null;
    try {
      bytes = fs.readFileSync(path.join(root, rel));
    } catch {
      // Absent files hash as absent.
    }
    hash.update(`${rel}\0`);
    hash.update(bytes === null ? "absent\0" : `${bytes.length}\0`);
    if (bytes !== null) hash.update(bytes);
  }
  return hash.digest("hex");
}

// The timing file of the open run, or null when the run's work folder is not
// a real folder or the file is not a regular file.
function timingFile(root, run) {
  const dir = path.join(root, run.work);
  if (unsafeDir(root, [CLOCK_DIR, WORK_DIR, run.work])) return null;
  const file = path.join(dir, TIMING_FILE);
  try {
    if (!fs.lstatSync(file).isFile()) return null;
  } catch (error) {
    if (error.code !== "ENOENT") return null;
  }
  return file;
}

export function readEvents(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return [];
  }
  const events = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line);
      if (event && typeof event === "object") events.push(event);
    } catch {
      // A torn or foreign line is skipped.
    }
  }
  return events;
}

// The last orchestrator lap that has no end line yet.
function openLap(events) {
  const ended = new Set(
    events.filter((event) => event.phase === "end").map((event) => event.inv)
  );
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if (
      event.source === "orchestrator" &&
      (event.phase === "start" || event.phase === "lap") &&
      !ended.has(event.inv)
    )
      return event.inv;
  }
  return null;
}

function append(root, run, file, event) {
  fs.mkdirSync(path.join(root, run.work), { recursive: true });
  // The folder may have been created as something else meanwhile.
  if (timingFile(root, run) !== file) return false;
  fs.appendFileSync(file, `${JSON.stringify(event)}\n`);
  return true;
}

const text = (value) =>
  typeof value === "string" && value.length > 0 ? value : null;

const identity = (value) =>
  typeof value === "string" && IDENTITY_PATTERN.test(value) ? value : null;

// A list of nonempty strings, sorted and deduplicated, or null when value is
// not one. An empty array is a known empty list.
function idList(value) {
  if (!Array.isArray(value)) return null;
  if (!value.every((item) => typeof item === "string" && item.length > 0))
    return null;
  return [...new Set(value)].sort();
}

// A map of nonempty IDs to nonempty labels with sorted keys, or null when
// value is not one. An empty object is a known empty map.
function labelMap(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const pairs = Object.entries(value);
  if (
    !pairs.every(
      ([key, label]) =>
        key.length > 0 && typeof label === "string" && label.length > 0
    )
  )
    return null;
  return Object.fromEntries(pairs.sort(([a], [b]) => (a < b ? -1 : 1)));
}

const OUTCOME_FIELDS = {
  failedTestIds: idList,
  failedTestLabels: labelMap,
  selectedTestIds: idList,
};

// The outcome fields of an outcomes file, or {} when it can't be read or
// parsed. Each field is validated later, on its own.
function readOutcomes(file) {
  try {
    const json = JSON.parse(fs.readFileSync(file, "utf8"));
    return json && typeof json === "object" && !Array.isArray(json) ? json : {};
  } catch {
    return {};
  }
}

// The machine's 1-minute load average and CPU count, unrounded. Throws when
// the platform reports neither a finite non-negative load nor a positive CPU
// count.
export function machineLoad(osModule = os) {
  const load1 = osModule.loadavg()[0];
  const cpus = osModule.cpus().length;
  if (!Number.isFinite(load1) || load1 < 0)
    throw new Error(`bad load average ${load1}`);
  if (!Number.isInteger(cpus) || cpus < 1)
    throw new Error(`bad CPU count ${cpus}`);
  return { load1, cpus };
}

// A machine is under load when its 1-minute load average is above its CPU
// count. Equal counts as quiet, and nothing is rounded first.
export const underLoad = (sample) => sample.load1 > sample.cpus;

// Appends a start line and returns its invocation id, or null when no run is
// open. A 40-hex tree is a tree id the caller already computed and is used as
// given; any other truthy tree hashes the working tree. commandId and
// inputIdentity, the caller's 64-hex digests of the exact command and its
// inputs, are written only when valid. An e2e-run start also records the
// machine load as load1 and cpus, unless sampling fails. Never throws.
export function startEvent(
  root,
  {
    source,
    step,
    scope = null,
    parent,
    tree = true,
    after,
    commandId,
    inputIdentity,
  } = {},
  env = process.env
) {
  try {
    const run = openRun(root, env);
    if (!run) return null;
    const file = timingFile(root, run);
    if (!file) return null;
    const inv = randomBytes(4).toString("hex");
    // An explicit parent, even null, wins. Then SDLC_TIMING_PARENT, then the
    // open orchestrator lap.
    let parentId;
    if (parent !== undefined)
      parentId = INV_PATTERN.test(parent ?? "") ? parent : null;
    else if (INV_PATTERN.test(env?.SDLC_TIMING_PARENT ?? ""))
      parentId = env.SDLC_TIMING_PARENT;
    else parentId = openLap(readEvents(file));
    const event = {
      v: 1,
      time: new Date().toISOString(),
      run: run.id,
      inv,
      parent: parentId,
      source: text(source),
      phase: "start",
      step: text(step),
      scope: text(scope),
      result: null,
      tests: null,
      tree:
        typeof tree === "string" && SHA_PATTERN.test(tree)
          ? tree
          : tree
            ? treeHash(root)
            : null,
      ms: null,
    };
    if (identity(commandId)) event.commandId = commandId;
    if (identity(inputIdentity)) event.inputIdentity = inputIdentity;
    if (event.source === "e2e-run") {
      try {
        Object.assign(event, machineLoad());
      } catch {
        // A failed sample leaves the load fields out.
      }
    }
    if (Array.isArray(after))
      event.after = after.filter((id) => INV_PATTERN.test(id));
    return append(root, run, file, event) ? inv : null;
  } catch {
    return null;
  }
}

// Appends the end line for inv, copying the start line's identity fields,
// commandId and inputIdentity included when the start has them. tests is the
// caller's test count. For e2e-run events it is the number of tests the
// finished shards were selected to run, recorded only when Playwright
// finished them; Playwright's records can't prove how many ran after an early
// stop. failedTestIds, failedTestLabels and selectedTestIds come from the
// options, else from the JSON object in outcomesFile; each is written only
// when valid, so an absent field means unknown, never empty. Returns its
// duration in ms, or null when nothing was written.
export function endEvent(
  root,
  inv,
  { result = null, tests = null, outcomesFile, ...outcomes } = {},
  env = process.env
) {
  try {
    if (!INV_PATTERN.test(inv ?? "")) return null;
    const run = openRun(root, env);
    if (!run) return null;
    const file = timingFile(root, run);
    if (!file) return null;
    const start = readEvents(file).find(
      (event) => event.inv === inv && event.phase === "start"
    );
    if (!start) return null;
    const now = new Date();
    const ms = Math.max(0, now.getTime() - Date.parse(start.time));
    const event = {
      v: 1,
      time: now.toISOString(),
      run: run.id,
      inv,
      parent: start.parent ?? null,
      source: start.source ?? null,
      phase: "end",
      step: start.step ?? null,
      scope: start.scope ?? null,
      result: text(result),
      tests: Number.isInteger(tests) && tests >= 0 ? tests : null,
      tree: start.tree ?? null,
      ms: Number.isFinite(ms) ? ms : null,
    };
    if (identity(start.commandId)) event.commandId = start.commandId;
    if (identity(start.inputIdentity))
      event.inputIdentity = start.inputIdentity;
    const fromFile =
      typeof outcomesFile === "string" && outcomesFile
        ? readOutcomes(outcomesFile)
        : {};
    for (const [field, normalize] of Object.entries(OUTCOME_FIELDS)) {
      const value = normalize(
        outcomes[field] !== undefined ? outcomes[field] : fromFile[field]
      );
      if (value) event[field] = value;
    }
    return append(root, run, file, event) ? event.ms : null;
  } catch {
    return null;
  }
}

// Runs fn inside a start/end pair. The result is pass, or fail when fn throws.
// meta.tests may be a number or a function of fn's value; meta.env overrides
// process.env.
export async function timed(root, meta, fn) {
  const env = meta?.env ?? process.env;
  const inv = startEvent(root, meta, env);
  try {
    const value = await fn(inv);
    const tests =
      typeof meta?.tests === "function" ? meta.tests(value) : meta?.tests;
    endEvent(root, inv, { result: "pass", tests }, env);
    return value;
  } catch (error) {
    endEvent(root, inv, { result: "fail" }, env);
    throw error;
  }
}

function parseFlags(args, allowed, booleans = []) {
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

class UsageError extends Error {}

export function main(argv = process.argv.slice(2), env = process.env) {
  const [command, ...rest] = argv;
  try {
    if (command === "start") {
      const { flags, positional } = parseFlags(
        rest,
        ["root", "source", "step", "scope", "parent"],
        ["no-tree"]
      );
      if (positional.length || !flags.source || !flags.step)
        throw new UsageError("start needs --source and --step");
      if (flags.parent !== undefined && !INV_PATTERN.test(flags.parent))
        throw new UsageError("--parent must be 8 hex characters");
      const inv = startEvent(
        path.resolve(flags.root ?? "."),
        {
          source: flags.source,
          step: flags.step,
          scope: flags.scope ?? null,
          parent: flags.parent,
          tree: !flags["no-tree"],
        },
        env
      );
      if (inv) process.stdout.write(`${inv}\n`);
      return 0;
    }
    if (command === "end") {
      const { flags, positional } = parseFlags(rest, [
        "root",
        "result",
        "tests",
        "outcomes-file",
      ]);
      if (positional.length !== 1 || !INV_PATTERN.test(positional[0]))
        throw new UsageError("end needs an 8-hex invocation id");
      if (!flags.result) throw new UsageError("end needs --result");
      if (flags.tests !== undefined && !/^\d+$/.test(flags.tests))
        throw new UsageError("--tests must be a non-negative integer");
      endEvent(
        path.resolve(flags.root ?? "."),
        positional[0],
        {
          result: flags.result,
          tests: flags.tests === undefined ? null : Number(flags.tests),
          outcomesFile:
            flags["outcomes-file"] === undefined
              ? undefined
              : path.resolve(flags["outcomes-file"]),
        },
        env
      );
      return 0;
    }
    if (command === "tree") {
      const { flags, positional } = parseFlags(rest, ["root"]);
      if (positional.length) throw new UsageError("tree takes no arguments");
      const tree = treeHash(path.resolve(flags.root ?? "."));
      if (tree) process.stdout.write(`${tree}\n`);
      return 0;
    }
    if (command === "base") {
      const { flags, positional } = parseFlags(rest, ["root", "run"]);
      if (positional.length) throw new UsageError("base takes no arguments");
      if (flags.run !== undefined && !isRunId(flags.run))
        throw new UsageError("--run must be an sdlc run id");
      const root = path.resolve(flags.root ?? ".");
      const id = flags.run ?? openRun(root, env)?.id;
      const base = id ? runBase(root, id) : null;
      if (base) process.stdout.write(`${base}\n`);
      return 0;
    }
    throw new UsageError(command ? `unknown command ${command}` : "no command");
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    process.stderr.write(`sdlc-timing: ${error.message}\n${USAGE}\n`);
    return 2;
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

if (isMain()) process.exitCode = main();
