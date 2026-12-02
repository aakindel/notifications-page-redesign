<!-- Generated from .agents/rules. Do not edit. Run pnpm agents:rules. -->

Check a fact before you state it whenever a read, a command or a dry run can
check it in under 60 seconds. Never hand the user a check you could run.

Every claim carries its evidence or its label in the same sentence:

- A checked claim names its evidence, such as `file:line`, a command and its
  output, or a doc.
- An unchecked claim says "I haven't checked" and names the check that would
  settle it.
- An inference names what it rests on.

Use no tags. A claim that is cheap to check gets checked, not labeled.

Load the governing skill before a governed action, such as a commit, a merge, a
dev server or a settings change. Read its steps before you run the first
command, not after a hook or the user stops you.

When a project's privacy rule or the sandbox blocks a check, hand the check to a
Codex worker or report it in a BLOCKAGES entry. Never retry it outside the
sandbox.

When you find that something you said is wrong, correct it in your next sentence
and say plainly that you were wrong.

Before you offer a change, a prevention or an idea the user didn't ask for, run
the suggestion check. It applies with or without agent-sdlc and in a worker's
reply. Read
[suggestions.md](~/.agents/skills/agent-skills/agent-verification/rules/suggestions.md)
for the markers, Test A, the fresh-context suggestion reviewer and its verdicts,
the evidence each suggestion names and what a failed Suggested FP xhigh line
becomes.

Checks have a write scope. In a quick-answer reply or a plain question, a check
may write only to OS temp folders and gitignored tool caches, such as a test's
`mkdtemp` folder or tsc's `tsbuildinfo`. A question with build intent and a
grill may also write scratch files under `zlocal/artifacts/`.

Read
[verification.md](~/.agents/skills/agent-skills/agent-verification/references/verification.md)
for the grill's option dry runs, the assumptions review that agent-sdlc runs
after the go-ahead, the proof ladder and the 60-second limit.

When a frontend task adds or changes an interaction or states a design goal,
name each check, its kind and its route before implementation starts. Read
[frontend-verification.md](~/.agents/skills/agent-skills/agent-verification/rules/frontend-verification.md)
for the kinds, the routes, the result lines and what to do when a route cannot
run.

When a change alters rendered UI, capture it before the first edit and again
after the change, and show the pairs in the final reply. Read
[before-and-after.md](~/.agents/skills/agent-skills/agent-verification/rules/before-and-after.md)
for when to use video, which variants to capture, the capture script and the
report section.
