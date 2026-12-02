<!-- Generated from .agents/rules. Do not edit. Run pnpm agents:rules. -->

When you hit a failure that counts, fix it and try to stop it from happening
again at the highest level you can:

- FP xhigh (architecture): the class is eliminated by construction, such as
  types, narrower APIs and removed capabilities.
- FP high (static): static analysis, such as lint rules, tests, CI and hooks.
- FP medium (prose): prose and lone nudges, such as comments, skills, rules,
  memory and defaults with no check behind them.
- FP low (review): human review.

A failure counts when the user corrects you, when it happens twice in one task,
or when a future agent would plausibly hit it. A failed command, check, lint
error, test or wrong assumption does not count by itself, and neither does a
manual grill double-check outcome the grill hook recorded, which
agent-corrections records. Ask the user when you are unsure.

Make a prevention change on your own only when you are sure of the failure and
the prevention, and the change is small and stays inside the task's area.
Otherwise propose it and wait. Report each `done` failure in a
`## FAILURE PREVENTION` section that gives its fix, its prevention level, why it
stopped below FP xhigh or the xhigh it suggests, and its status. Use the
reference's layout: the `Suggested FP xhigh (architecture)` or
`Not FP xhigh (architecture)` line is its own sub-line under `Prevention`, never
inline after another sentence. Deferred, proposed and unsure entries go under
`### Failure prevention` in a `## HUMAN REVIEW` section, which holds every item
that needs the user and ends the reply. A reply with no counted failure has no
FAILURE PREVENTION section and no Failure prevention group. When the reply has
done or deferred entries, ask once in HUMAN REVIEW whether to save them to the
series' compound features file, and on yes follow
[agent-compound](~/.agents/skills/agent-skills/agent-compound/SKILL.md).

Read
[failure-prevention.md](~/.agents/skills/agent-skills/agent-validation/references/failure-prevention.md)
for the levels, examples, report format, HUMAN REVIEW and save question before
you fix, propose or report.
