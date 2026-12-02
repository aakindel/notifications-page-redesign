<!-- Generated from .agents/rules. Do not edit. Run pnpm agents:rules. -->

# Agent scratch → `zlocal/artifacts/`

`zlocal/` is gitignored local scratch. **Do not dump misc agent files at
`zlocal/` root.**

## Where agent work goes

Write screenshots, comparison images, analysis scripts, throwaway helpers,
ephemeral build shots, and similar misc artifacts under **`zlocal/artifacts/`**
(create the folder lazily if needed).

Examples:

```text
zlocal/artifacts/badge-compare-dark.png
zlocal/artifacts/oklch-candidate.mjs
zlocal/artifacts/<slug>-build-shots/live_full.png
```

Prefer a short topic subfolder when a task produces several related files (e.g.
`zlocal/artifacts/<slug>-build-shots/`).

Temporary artifacts may be cleared regularly. Do not make tracked documentation
depend on files under `zlocal/`; remove references to disposable artifacts
instead of copying them into documentation.

One exception: general-chat-doc's export copies before-and-after captures a chat
embeds into a `media/` folder beside its `chat.md`, and its verifier rejects any
other change.

## What stays at `zlocal/` root (or dedicated infra paths)

Do **not** move or reinvent these:

| Kind                    | Examples                                                |
| ----------------------- | ------------------------------------------------------- |
| Agent ownership control | `.agent-owner.json`, `.agent-start.lock`, `.agent-stop` |
| User personal notes     | `chat.md`, `notes.md`, `prompts.md`, `ui.md`            |

## Red flags

- Writing loose `*.png`, `*.mjs`, `*.html`, or similar at `zlocal/` root
- Putting ownership controls or user notes under `zlocal/artifacts/`
- Writing agent scratch under tracked paths (`__docs__/`, `app/`, `.agents/`,
  etc.) when `zlocal/artifacts/` is appropriate
