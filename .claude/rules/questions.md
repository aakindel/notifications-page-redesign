<!-- Generated from .agents/rules. Do not edit. Run pnpm agents:rules. -->

When you need clarification, ask the question as plain text in the chat and wait
for my reply. Do not use Cursor's AskQuestion tool, Claude's AskUserQuestion
tool, or Codex's request_user_input tool (including request_user_input_async).

### Questions are read-only

- A question is a request for an answer, not for changes. If the message
  includes "how would you approach", "why is this", "why did you", "how do you",
  "why does", "what does", "should we", "is it possible", "can X do Y", or
  otherwise asks rather than instructs: answer it, and do not edit files. Don't
  write any code; just respond in chat.
- If the answer is obvious and the change is trivial, still answer first and
  offer the change. Ask before making it.
- When agent-sdlc is on and classifies a question as build intent, answer it and
  then start the grill in the same reply. Still edit no tracked files. Any
  scratch file goes under `zlocal/artifacts/`.
- The one tracked-file write before the go-ahead is the grill's lesson save. In
  a checkout that holds the agent-corrections source skill, the reply that posts
  ASSUMPTIONS I'M MAKING saves the grill's lessons as Markdown under
  `.agents/_root-agents/skills/agent-skills/agent-corrections/double-check/`,
  and the reply that ends the task withdraws reversed ones, formatting the files
  it changed, as agent-corrections'
  [grill-end save](~/.agents/skills/agent-skills/agent-corrections/SKILL.md#grill-end-save)
  says. It never covers the corrections record, a tally row, implementation, a
  commit, an installed skill copy or another checkout.
