<!-- agent-rules-start -->

<!-- Generated from .agents/rules. Do not edit. Run pnpm agents:rules. -->

## Agent Rules

Codex loads this index, not the linked `.mdc` files. Before work, read every always-applied rule body, then follow it for the rest of the session. Cursor also loads the `.mdc` files directly.

Keep rule bodies in `.agents/rules`. Codex concatenates project instruction files (`AGENTS.md`, nested `AGENTS.override.md`) into one chain capped at 32 KiB by default (`project_doc_max_bytes`). Inlining those bodies would consume that budget. Files the agent reads from the links do not.

### Always applied

- [agent-collaboration](/.agents/rules/agent-collaboration.mdc) — Use /agent-collaboration when delegating Claude or Opus reviews from Codex. The skill covers CLI invocation, exact model and effort, authorized context, and necessary native launches; the native subagent tool cannot launch Claude.
- [agent-environment](/.agents/rules/agent-environment.mdc) — When the environment blocks a correct action and no repo guidance covered it, remove the blockage at the highest FP level and report it in a BLOCKAGES h2 section before any FAILURE PREVENTION section, with entries that need the user in the closing HUMAN REVIEW section. Blockages are not failures.
- [agent-isolation](/.agents/rules/agent-isolation.mdc) — When verification needs a server, use `pnpm dev:agent` and stop it, never `pnpm dev`. Use /agent-isolation. Never kill the user's Next process. Use when verifying UI, starting a local server, or touching Next processes.
- [agent-sdlc](/.agents/rules/agent-sdlc.mdc) — At the start of every request, run the agent-sdlc reader. When it prints true, load /agent-sdlc and follow its Process section. When it prints false, skip it. AGENT_SDLC in lib/dev/dev-config.json controls the value.
- [agent-validation](/.agents/rules/agent-validation.mdc) — When a failure counts, prevent it at the highest level: FP xhigh code, FP high static analysis, FP medium prose, FP low human review. Report done entries in a FAILURE PREVENTION h2 section that gives the fix, the level and why it stopped below FP xhigh or the xhigh it suggests; entries that need the user go in the HUMAN REVIEW h2 section that ends the reply.
- [agent-verification](/.agents/rules/agent-verification.mdc) — Check a fact before stating it when a read, a command or a dry run settles it in under 60 seconds. Name the evidence in the same sentence, or say I haven't checked plus the check that would settle it. Load the governing skill before a governed action, and correct a wrong statement at once. Check a suggestion's claim and name its evidence before you offer it. Pick each frontend check's kind and route with frontend-verification: Playwright, Playwright MCP or a user step. Capture before-and-after screenshots or videos of rendered UI changes and show them in the final reply.
- [general-fix](/.agents/rules/general-fix.mdc) — After Tailwind class edits or changes that affect types, use /general-fix. Run canonical classes, applicable edited-file ESLint, then the full typecheck in that order.
- [grill](/.agents/rules/grill.mdc) — Grill ambiguous requirements before building. Use /general-grill when scope, behavior, or success criteria are unclear. Skip when requirements are already concrete. After all remaining relevant grill questions are asked and answered, post ASSUMPTIONS I'M MAKING and wait. Under agent-sdlc the pattern block follows, and the assumptions review runs after the go-ahead. If no questions were asked, skip the assumptions.
- [zlocal-artifacts](/.agents/rules/project/zlocal-artifacts.mdc) — Put agent scratch (screenshots, one-off scripts, build shots) under zlocal/artifacts/, never loose in zlocal/. Infrastructure and user notes stay at zlocal/ root.
- [questions](/.agents/rules/questions.mdc) — Ask questions as plain chat text, not Cursor's AskQuestion tool, Claude's AskUserQuestion tool, or Codex's request_user_input tool. User questions are read-only: answer in chat and do not edit files.
- [ui-library](/.agents/rules/ui-library.mdc) — Reuse existing ui-library components and layouts before building new UI. Use when creating or refactoring components, layouts, page shells, dialogs, tables, sidebars, forms, navigation, command palettes, querybuilders, toasts, sheets, tabs, or similar elements.
- [writing](/.agents/rules/writing.mdc) — Cut AI tells from any writing. Use /general-writing on chat replies, docs, skills, rules, and other prose.

<!-- agent-rules-end -->
