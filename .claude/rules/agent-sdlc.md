<!-- Generated from .agents/rules. Do not edit. Run pnpm agents:rules. -->

At the start of every request, questions included, run this exact command:

```bash
node ~/.agents/skills/agent-skills/agent-sdlc/scripts/read-agent-sdlc.mjs
```

- `true`: load the /agent-sdlc skill and follow its Process section. If the
  skill is absent from the host's skill catalog, read
  `~/.agents/skills/agent-skills/agent-sdlc/SKILL.md`.
- `false`: skip agent-sdlc for this request.
- A line starting with `agent-sdlc:` is a config warning. Mention it in the
  reply.
- If the script does not exist, say that agent-sdlc is not installed on this
  machine and continue without it.

Running the check does not make a question editable. Questions stay read-only.
When the reader prints `true`, a question with build intent opens a build task
that answers it, then grills without editing tracked files.
