#!/usr/bin/env node
/**
 * Turn hook for agent-sdlc's run clock. It runs on Claude and Codex `Stop` and
 * `UserPromptSubmit`. A Stop runs the installed clock's `turn-end <session>`
 * and a UserPromptSubmit runs `turn-start <session>`, with the payload's
 * `session_id`. The clock records the event only when exactly one run is open
 * and its marker names that session, so a worker's own Stop records nothing.
 * `stop_hook_active: true` still records, because a blocked Stop that fires
 * again is the turn's real end.
 *
 * The hook checks only that `session_id` is a short one-line string; the
 * clock owns the session pattern. The clock runs in the checkout that holds
 * this file's `.agents/hooks/` folder, never the payload's `cwd`, and without
 * `SDLC_RUN_ID`, so no env override picks the run.
 *
 * Before it spawns the clock, it lstats `zlocal/artifacts/agent-sdlc/runs`
 * under the clock's project root: the first folder at or above the checkout
 * that holds `.git`, as read-agent-sdlc's projectRoot finds it, or the
 * checkout when there is none. When that folder is not a real
 * directory or holds no entries, no run is open, so it exits without spawning
 * and adds no clock start-up time to the turn.
 *
 * It writes nothing to stdout, because Claude adds UserPromptSubmit stdout to
 * the prompt. It persists nothing of the payload and never blocks. A missing
 * installed clock is a no-op, and an older clock's usage exit is ignored. One
 * DEADLINE_MS budget covers reading stdin and the clock. Every path exits 0.
 *
 * Porting it to another project takes this file and its two
 * `.agents/sync-policy.json` entries, `sdlc-clock-turn-end` and
 * `sdlc-clock-turn-start`. Generated Codex hooks record nothing until the
 * user trusts them through `/hooks`.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEADLINE_MS = 2000;
const MAX_SESSION = 256;
const PHASES = { Stop: "turn-end", UserPromptSubmit: "turn-start" };
const CLOCK = ".agents/skills/agent-skills/agent-sdlc/scripts/sdlc-clock.mjs";
const RUNS = "zlocal/artifacts/agent-sdlc/runs";
const checkout = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".."
);

// The clock's project root, found the way read-agent-sdlc's projectRoot finds
// it: the first folder at or above `from` that holds `.git`, else `from`.
function projectRoot(from) {
  for (let dir = from; ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, ".git"))) return dir;
    if (path.dirname(dir) === dir) return from;
  }
}

// Resolves stdin's text, or null when it doesn't close before the deadline.
function readStdin(deadline) {
  return new Promise((resolve) => {
    const chunks = [];
    const timer = setTimeout(() => {
      process.stdin.destroy();
      resolve(null);
    }, deadline - Date.now());
    process.stdin.on("data", (chunk) => chunks.push(chunk));
    process.stdin.on("error", () => {
      clearTimeout(timer);
      resolve(null);
    });
    process.stdin.on("end", () => {
      clearTimeout(timer);
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
  });
}

async function main() {
  const deadline = Date.now() + DEADLINE_MS;
  const text = await readStdin(deadline);
  if (!text) return;
  const payload = JSON.parse(text);
  const phase = PHASES[payload?.hook_event_name];
  const session = payload?.session_id;
  if (!phase || typeof session !== "string") return;
  if (!session || session.length > MAX_SESSION || /[\r\n]/.test(session))
    return;
  const runs = path.join(projectRoot(checkout), RUNS);
  if (!fs.lstatSync(runs, { throwIfNoEntry: false })?.isDirectory()) return;
  if (fs.readdirSync(runs).length === 0) return;
  const clock = path.join(os.homedir(), CLOCK);
  if (!fs.statSync(clock, { throwIfNoEntry: false })?.isFile()) return;
  const remaining = deadline - Date.now();
  if (remaining <= 0) return;
  const env = { ...process.env };
  delete env.SDLC_RUN_ID;
  spawnSync(process.execPath, [clock, phase, session], {
    cwd: checkout,
    env,
    stdio: "ignore",
    timeout: remaining,
    killSignal: "SIGKILL",
  });
}

try {
  await main();
} catch {
  // The hook never blocks a turn, so every path exits 0.
}
