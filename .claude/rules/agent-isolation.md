<!-- Generated from .agents/rules. Do not edit. Run pnpm agents:rules. -->

When verifying UI or touching Next processes, use the /agent-isolation skill and
follow the project's verification requirements. When verification needs a
server, use `pnpm dev:agent` and stop it before finishing; never `pnpm dev`.
Never kill the user's Next process. If sandbox permissions block
`pnpm dev:agent` startup, immediately retry that command using the tool's
permission-escalation mechanism without a separate chat confirmation. Respect
the host's approval decision and report the initial block and retry outcome
afterwards. Report unrelated blocked commands and leave them stopped.

When the project has a worktree server (`scripts/dev/worktree-dev.sh`), that
server belongs to the user: stop it only through kill-worktree-server or
merge-worktree, and `pnpm dev:agent:stop` never touches it.
