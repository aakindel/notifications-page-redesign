#!/usr/bin/env node
/**
 * Process-isolation guard for frontend projects. Blocks commands that would
 * kill the user's Next process or steal `.next/dev/lock`.
 *
 * Node rather than bash+jq: jq is not guaranteed to be installed, and the
 * Cursor hook is registered failClosed, so a missing dependency would block
 * every command.
 *
 * Reads the hook payload on stdin, writes a permission decision on stdout.
 * Decisions are deny (never correct for an agent), ask (the user should see
 * it), or allow. "ask" is what keeps an agent from self-authorizing: it
 * cannot approve its own escalation by adding a flag.
 *
 * Cursor sends `{ command }`. Claude and Codex send `{ tool_input.command }`.
 * Cursor receives flat decision fields. Claude and Codex receive only
 * `hookSpecificOutput`; allowed commands exit 0 without output.
 *
 * Claude has no failClosed. Any hook exit other than 2 lets the command
 * through, so unexpected errors exit 2.
 *
 * Codex PreToolUse does not support permissionDecision "ask". It marks the
 * hook failed and continues the command. This script maps ask to deny when
 * the payload has a Codex `turn_id`.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

function decide(command) {
  const cmd = command.trim();

  return judgeProcessInterference(cmd);
}

/* The patterns match command text, so a doc edit that only quotes these words
   is blocked too. This hint gives the agent the route past it. */
const QUOTED_TEXT_HINT =
  "If the command only quotes these words in text being written, such as a doc edit, write the edit to a script under `zlocal/artifacts/<topic>/` with the Write tool and run it by path.";

/* Killing whatever holds a port, or whatever a process lookup names next or
   node, reaches the user's server as surely as pkill does: `kill $(lsof -ti
   :3000)`, `lsof -ti tcp:3000 | xargs kill`, `fuser -k 3000/tcp` or `kill
   $(pgrep -f next)`, with `pidof` as a lookup, `fuser --kill` as the long form
   and the kill-port package run through npx, pnpm dlx, yarn dlx or bunx. The
   threat is an agent's ordinary mistake, not hostile indirection. This is a
   text match, not a shell parser, so any kill beside an lsof counts, and a
   quoted mention is blocked too. The kill word skips hyphenated names such as
   kill-worktree-server. A plain `kill <pid>` stays allowed: the guard cannot
   tell whose PID it is. */
const KILL_WORD = /(?<![\w-])kill(?![\w-])/;
const PORT_LOOKUP = /\blsof\b/;
const PROCESS_LOOKUP = /\b(?:pgrep|pidof|ps)\b/;
const DEV_PROCESS = /\[n\](?:ext|ode)\b|\b(?:next|node)\b/;
const FUSER_PORT_KILL =
  /\bfuser\b(?=[^;&|\n]*\s(?:-[A-Za-z]*k|--kill\b))(?=[^;&|\n]*(?:\b\d+\/(?:tcp|udp)\b|\s-[A-Za-z]*n\s+(?:tcp|udp)\b))/;
const KILL_PORT_RUN =
  /\b(?:npx|bunx|(?:pnpm|yarn)\s+dlx)\b[^;&|\n]*(?<![\w-])kill-port(?![\w-])/;

function killsBySelector(cmd) {
  return (
    FUSER_PORT_KILL.test(cmd) ||
    KILL_PORT_RUN.test(cmd) ||
    (KILL_WORD.test(cmd) &&
      (PORT_LOOKUP.test(cmd) ||
        (PROCESS_LOOKUP.test(cmd) && DEV_PROCESS.test(cmd))))
  );
}

function judgeProcessInterference(cmd) {
  /* A sandboxed pkill is a no-op, so this only ever fires once the command has
     escaped the sandbox — which is exactly when it reaches the user's stack. */
  if (
    /\b(pkill|killall)\b/.test(cmd) &&
    /(next|convex|concurrently|node)/.test(cmd)
  ) {
    return deny(
      "kills processes that may belong to the user's dev stack",
      "Blocked: this can kill the user's Next process. Stop only servers you started — `pnpm dev:agent:stop` for the agent server, or the E2E scripts' own teardown. " +
        QUOTED_TEXT_HINT
    );
  }

  if (killsBySelector(cmd)) {
    return deny(
      "kills whatever holds a port or matches a next or node process, which may be the user's dev server",
      "Blocked: this kills whatever holds a port, or whatever a process lookup names next or node, and that can be the user's Next server. Stop only servers you started — `pnpm dev:agent:stop` for the agent server, or the E2E scripts' own teardown. The worktree server belongs to the user: stop it only through kill-worktree-server or merge-worktree, when the user asks. A plain `kill <pid>` of a process you started stays allowed. " +
        QUOTED_TEXT_HINT
    );
  }

  /* Removing the user's dev lock is how a second server steals their build dir.
     The agent and E2E locks live in their own dist dirs and are fine to clear. */
  if (/\brm\b[^;&|]*\.next\/dev\/lock/.test(cmd)) {
    return deny(
      "removes the user's Next dev lock",
      "Blocked: `.next/dev/lock` belongs to the user's `pnpm dev`. Clear only `.next-agent/dev/lock` or `.next-e2e/dev/lock`. " +
        QUOTED_TEXT_HINT
    );
  }

  if (/(^|\s)(pnpm|npm|yarn)\s+dev(\s|$)/.test(cmd)) {
    return ask(
      "starts the user's dev stack",
      "Use `pnpm dev:agent` for verification — it coexists with the user's server and you can stop it with `pnpm dev:agent:stop`. Only run `pnpm dev` if the user asked for it."
    );
  }

  return null;
}

function decision({ permission, userReason, agentMessage }) {
  const prefix =
    permission === "deny"
      ? "Agent isolation: blocked — "
      : "Agent isolation: needs approval — ";
  const user_message = `${prefix}${userReason}`;

  return {
    permission,
    user_message,
    agent_message: agentMessage,
  };
}

function deny(userReason, agentMessage) {
  return decision({ permission: "deny", userReason, agentMessage });
}

function ask(userReason, agentMessage) {
  return decision({ permission: "ask", userReason, agentMessage });
}

function commandFromPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("The isolation guard received an invalid payload.");
  }

  const toolInput = payload.tool_input;

  // Native PreToolUse input takes precedence over Cursor's flat field.
  if (toolInput && typeof toolInput.command === "string") {
    return toolInput.command;
  }

  if (!("tool_input" in payload) && typeof payload.command === "string") {
    return payload.command;
  }

  throw new Error("The isolation guard could not read the command.");
}

function isCodexPayload(payload) {
  return typeof payload.turn_id === "string" && payload.turn_id.length > 0;
}

function decideFromPayload(payload) {
  const decided = decide(commandFromPayload(payload));

  if (!decided) return { permission: "allow" };

  if (decided.permission === "ask" && isCodexPayload(payload)) {
    const reason =
      typeof decided.user_message === "string"
        ? decided.user_message.replace(
            /^Agent isolation: needs approval — /,
            ""
          )
        : "this command needs approval";

    return deny(
      reason,
      "Codex PreToolUse does not support ask, so this command is blocked instead of prompting. Use `pnpm dev:agent` for verification, or ask the user to run it."
    );
  }

  return decided;
}

function decideFromInput(raw) {
  const payload = JSON.parse(raw);
  const decided = decideFromPayload(payload);

  if (isCodexPayload(payload) || "tool_input" in payload) {
    if (decided.permission === "allow") return "";

    return JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: decided.permission,
        permissionDecisionReason: decided.agent_message,
      },
    });
  }

  return JSON.stringify(decided);
}

function failClosed(error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`
  );
  process.exit(2);
}

function runSelfTest() {
  const commands = [
    ["date", "allow"],
    ["pnpm dev:agent", "allow"],
    ["pnpm dev", "ask"],
    ['pkill -f "next dev"', "deny"],
    ["rm .next/dev/lock", "deny"],
  ];
  // Port and next/node selectors feeding a kill are denied; a plain PID kill,
  // read-only lookups and the ownership-based stop scripts are allowed.
  const processCases = [
    ["kill $(lsof -ti :3000)", "deny"],
    ["kill -9 $(lsof -t -i:3000)", "deny"],
    ["kill -s KILL $(lsof -ti tcp:3000)", "deny"],
    ["kill `lsof -ti :3000`", "deny"],
    ["lsof -ti tcp:3000 | xargs kill -9", "deny"],
    ["lsof -t -i :3000 |xargs  kill", "deny"],
    ["fuser -k 3000/tcp", "deny"],
    ["fuser -k -n tcp 3000", "deny"],
    ["fuser -n tcp -k 3000", "deny"],
    ["fuser -KILL -k 3000/tcp", "deny"],
    ["kill $(pgrep -f next)", "deny"],
    ["kill -9 $(pgrep -x node)", "deny"],
    ["pgrep -f 'next dev' | xargs kill", "deny"],
    ["kill $(ps aux | grep '[n]ext' | awk '{print $2}')", "deny"],
    ["ps -eo pid,comm | awk '/node/ {print $1}' | xargs kill -TERM", "deny"],
    ["echo 'never run kill $(lsof -ti :3000)' >> notes.md", "deny"],
    ['git commit -m "docs: fuser -k 3000/tcp frees a port"', "deny"],
    ["fuser --kill 3000/tcp", "deny"],
    ["fuser --kill -n tcp 3000", "deny"],
    ["kill $(pidof node)", "deny"],
    ["pidof next | xargs kill -9", "deny"],
    ["npx kill-port 3000", "deny"],
    ["npx kill-port --port 3000", "deny"],
    ["npx -y kill-port@latest 3000", "deny"],
    ["pnpm dlx kill-port 3000", "deny"],
    ["yarn dlx kill-port 3000", "deny"],
    ["bunx kill-port 3000", "deny"],
    ["kill 12345", "allow"],
    ["pidof node", "allow"],
    ["pnpm add -D kill-port", "allow"],
    [
      "node ~/.agents/skills/agent-skills/agent-worktrees/kill-worktree-server/scripts/kill-worktree-server.mjs && ps -p 123",
      "allow",
    ],
    ["kill -9 12345", "allow"],
    ["kill -TERM 12345 67890", "allow"],
    ["lsof -i :3000", "allow"],
    ["lsof -ti tcp:3000", "allow"],
    ["fuser 3000/tcp", "allow"],
    ["ps aux | grep '[n]ext'", "allow"],
    ["pgrep -f next", "allow"],
    ["pnpm dev:agent:stop", "allow"],
    ["pnpm dev:worktree:stop", "allow"],
    ["pnpm test:e2e --affected", "allow"],
  ];
  commands.push(...processCases);
  let checked = 0;

  function invoke(raw) {
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(import.meta.url)],
      {
        input: raw,
        encoding: "utf8",
        timeout: 5000,
      }
    );
    assert.ifError(result.error);
    assert.equal(result.signal, null);

    return result;
  }

  for (const provider of ["cursor", "claude", "codex"]) {
    for (const [command, permission] of commands) {
      const payload =
        provider === "cursor"
          ? { command }
          : {
              hook_event_name: "PreToolUse",
              tool_name: "Bash",
              tool_input: { command },
              ...(provider === "codex" ? { turn_id: "t1" } : {}),
            };
      const expected =
        provider === "codex" && permission === "ask" ? "deny" : permission;
      const result = invoke(JSON.stringify(payload));
      const label = `${provider}: ${command}`;
      assert.equal(result.status, 0, label);
      assert.equal(result.stderr, "", label);

      if (provider !== "cursor" && expected === "allow") {
        assert.equal(result.stdout, "", label);
      } else {
        const output = JSON.parse(result.stdout);

        if (provider === "cursor") {
          assert.equal(output.permission, expected, label);
          assert.deepEqual(
            Object.keys(output).sort(),
            expected === "allow"
              ? ["permission"]
              : ["agent_message", "permission", "user_message"],
            label
          );
        } else {
          // Reject mixed-provider fields at the actual stdout boundary.
          assert.deepEqual(Object.keys(output), ["hookSpecificOutput"], label);
          const decision = output.hookSpecificOutput;
          assert.deepEqual(
            Object.keys(decision).sort(),
            ["hookEventName", "permissionDecision", "permissionDecisionReason"],
            label
          );
          assert.equal(decision.hookEventName, "PreToolUse", label);
          assert.equal(decision.permissionDecision, expected, label);
          assert.ok(decision.permissionDecisionReason.trim(), label);
        }

        // Every pattern deny tells the agent how to write quoted text.
        if (permission === "deny") {
          const reason =
            provider === "cursor"
              ? output.agent_message
              : output.hookSpecificOutput.permissionDecisionReason;
          assert.ok(reason.includes(QUOTED_TEXT_HINT), label);
        }
      }

      checked += 1;
    }
  }

  for (const raw of [
    "{",
    "null",
    "[]",
    "42",
    "{}",
    '{"command":42}',
    '{"turn_id":"t1","tool_input":{}}',
    '{"command":"date","tool_input":{"command":42}}',
  ]) {
    const result = invoke(raw);
    assert.equal(result.status, 2, raw);
    assert.equal(result.stdout, "", raw);
    assert.ok(result.stderr.trim(), raw);
    checked += 1;
  }

  process.stdout.write(`ok ${checked} guard process fixtures\n`);
}

if (process.argv.includes("--self-test")) {
  runSelfTest();
} else {
  let input = "";
  process.stdin.setEncoding("utf-8");
  process.stdin.on("data", (chunk) => (input += chunk));
  process.stdin.on("end", () => {
    try {
      process.stdout.write(decideFromInput(input));
    } catch (error) {
      failClosed(error);
    }
  });
}
