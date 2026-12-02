<!-- Generated from .agents/rules. Do not edit. Run pnpm agents:rules. -->

## Blockages

A blockage is the environment stopping a correct action:

- a sandbox denial, such as EPERM, "Operation not permitted", a refused port
  bind, `ps` or a socket;
- a permission denial by the user or the auto-mode classifier;
- a host OS problem, such as a Chromium launch failure or a stuck process;
- a missing tool or runtime.

Test, lint and type failures, your own mistakes, and tool conflicts such as Edit
refusing a changed file are not blockages. Blockages are not failures, so they
never go in a FAILURE PREVENTION section or a compound `features.md`. This
applies in every turn, including questions, planning, exports and skill runs.

Report a blockage only when nothing from the repo covered it, or when following
that guidance failed. A rule, a skill step, or a message from a repo hook or
script that tells you how to get past it is coverage. The host's generic advice,
such as Claude's sandbox instruction to retry with the sandbox disabled, is not.

Remove each blockage at the highest level you can, using the agent-validation
levels:

- FP xhigh (architecture): config or code that removes the blockage by
  construction.
- FP high (static): a hook, script or test that catches it or prints the next
  step.
- FP medium (prose): prose in the skill or rule that runs the operation, or a
  lone nudge.
- FP low (review): the user does a step.

A change that loosens the sandbox or permissions always waits for the user's
go-ahead. Never widen your own sandbox.

Report each `done` blockage in a `## BLOCKAGES` section placed before any
FAILURE PREVENTION section. Deferred, proposed and unsure entries go under
`### Blockages` in the `## HUMAN REVIEW` section, which ends the reply. A reply
with no reportable blockage has no BLOCKAGES section and no Blockages group.
When the reply has done or deferred entries, ask once in HUMAN REVIEW whether to
save them to the blockages record, and on yes follow
[agent-unblock](~/.agents/skills/agent-skills/agent-environment/agent-unblock/SKILL.md).

Read
[blockage-report.md](~/.agents/skills/agent-skills/agent-environment/references/blockage-report.md)
for the report format, HUMAN REVIEW and save question before you report.
