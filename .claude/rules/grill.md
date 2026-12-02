<!-- Generated from .agents/rules. Do not edit. Run pnpm agents:rules. -->

When scope, behavior, or success criteria are unclear, use the /general-grill
skill to interview the user relentlessly about every aspect of the requirements
until you reach a shared understanding with the user. Skip when requirements are
already concrete. Use the question structure from the /general-grill skill when
asking questions. Ask grill questions one at a time until every remaining
relevant Question N of ~M has been asked and answered. Extra spec in an answer
may make later questions redundant, add new questions, or leave the planned set
unchanged. Skip a later question, or fold it into the later assumptions list,
only when extra spec made it redundant. When no remaining relevant question is
left to ask, post ASSUMPTIONS I'M MAKING and wait. In a checkout that holds the
agent-corrections source skill, that reply also saves the grill's lessons under
its `double-check/` folder, as agent-corrections'
[grill-end save](~/.agents/skills/agent-skills/agent-corrections/SKILL.md#grill-end-save)
says, and the reply that ends the task withdraws reversed ones. That is the only
write before the go-ahead: it never touches the corrections record, a tally row,
an installed skill copy or another checkout. Under agent-sdlc, the pattern block
follows the assumptions, and the assumptions review runs after the go-ahead as
the pattern's first step. A grill answer is not proceed-to-build, even when it
includes extra spec. Do not fold still-open questions into assumptions or into
silent implementation. If no grill question was asked, skip the assumptions list
and start building, unless agent-sdlc runs the build route, which posts the
pattern block and waits instead. When the user asks to double-check a posted
grill question, answer with general-grill's manual double-check step, and print
its AGENT CORRECTIONS section in the reply that ends the task.
