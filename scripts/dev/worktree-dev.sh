#!/usr/bin/env bash
# User-owned per-worktree Next server for pnpm dev:worktree and launch-worktree-server.
# Builds into .next-worktree on ports 3300-3349. Stop with pnpm dev:worktree:stop
# or kill-worktree-server, through this wrapper's ownership token.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
cd "$ROOT_DIR"
source "${ROOT_DIR}/scripts/verification/verification-lifecycle.sh"

PORT_START=3300
PORT_END=3349
DIST_DIR="${ROOT_DIR}/.next-worktree"
STOP_FILE="${ROOT_DIR}/zlocal/.worktree-server-stop"
OWNER_FILE="${ROOT_DIR}/zlocal/.worktree-server.json"
START_LOCK="${ROOT_DIR}/zlocal/.worktree-server-start.lock"
mkdir -p "${ROOT_DIR}/zlocal"
if ! mkdir "${START_LOCK}" 2>/dev/null; then
  echo "Another worktree wrapper holds the startup lock. Inspect ownership before retrying." >&2
  exit 1
fi
printf '%s\n' "$$" > "${START_LOCK}/pid"
trap 'rm -f "${START_LOCK}/pid"; rmdir "${START_LOCK}" 2>/dev/null || true' EXIT
if node - "${ROOT_DIR}/zlocal/.worktree-server-merge.lock/pid" <<'NODE'
const fs = require("node:fs");
try {
  const text = fs.readFileSync(process.argv[2], "utf8").trim();
  const pid = Number(text);
  if (!/^[1-9][0-9]*$/.test(text) || !Number.isSafeInteger(pid)) process.exit(1);
  try {
    process.kill(pid, 0);
  } catch (error) {
    if (error.code === "ESRCH") process.exit(1);
  }
} catch (error) {
  if (error.code === "ENOENT") process.exit(1);
  throw error;
}
NODE
then
  echo "A merge is stopping this worktree's server. Nothing was started." >&2
  exit 1
fi

is_port_free() {
  node "${ROOT_DIR}/scripts/dev/runtime-servers.mjs" free-port "${ROOT_DIR}" "$1" "$1" >/dev/null
}

find_free_port() {
  node "${ROOT_DIR}/scripts/dev/runtime-servers.mjs" free-port "${ROOT_DIR}" "${PORT_START}" "${PORT_END}"
}

# The record needs inspection; Next itself arbitrates its build lock.
if [[ -e "${OWNER_FILE}" || -L "${OWNER_FILE}" ]]; then
  echo "A worktree server record exists. Run kill-worktree-server, or launch-worktree-server to inspect it." >&2
  exit 1
fi

if [[ "${PORT:-}" =~ ^[0-9]{4}$ ]] && ((10#${PORT} >= PORT_START && 10#${PORT} <= PORT_END)) && is_port_free "$PORT"; then
  PORT="$((10#${PORT}))"
else
  PORT="$(find_free_port)" || {
    echo "No free port in range ${PORT_START}-${PORT_END}" >&2
    exit 1
  }
fi

rm -f "${STOP_FILE}"

NEXT_PID=""
STOP_WATCHER_PID=""

CLEANUP_STARTED=0
cleanup() {
  ((CLEANUP_STARTED == 0)) || return
  CLEANUP_STARTED=1
  local clean=1
  if [[ -n "${STOP_WATCHER_PID}" ]] && kill -0 "${STOP_WATCHER_PID}" 2>/dev/null; then
    kill "${STOP_WATCHER_PID}" 2>/dev/null || true
  fi
  STOP_WATCHER_PID=""

  if [[ -n "${NEXT_PID}" ]] && kill -0 "${NEXT_PID}" 2>/dev/null; then
    echo "[worktree] Stopping Next.js (pid ${NEXT_PID})"
    verification_stop "${NEXT_PID}" || clean=0
  fi
  NEXT_PID=""

  if ((clean == 1)); then
    rm -f "${STOP_FILE}"
    node - "${OWNER_FILE}" "${OWNER_TOKEN:-}" <<'NODE'
const fs = require("node:fs");
const [file, token] = process.argv.slice(2);
try {
  if (JSON.parse(fs.readFileSync(file, "utf8")).token === token) fs.unlinkSync(file);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
NODE
    rm -f "${START_LOCK}/pid"
    rmdir "${START_LOCK}" 2>/dev/null || true
  fi
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# The stop request arrives as a file rather than a signal, because a sandboxed
# shell may write into the workspace but may not signal a process another shell
# started. Next is this shell's own child, so killing it from here is allowed.
watch_for_stop_request() {
  while true; do
    if [[ -f "${STOP_FILE}" ]] && [[ "$(cat "${STOP_FILE}")" == "${OWNER_TOKEN}" ]]; then
      echo "[worktree] Owned stop requested"
      kill "${NEXT_PID}" 2>/dev/null || true
      return
    fi
    sleep 0.5
  done
}

unset NEXT_AGENT NEXT_E2E
export NEXT_WORKTREE=1
export WORKTREE_RUN_ID="$(node -e 'process.stdout.write(require("node:crypto").randomUUID())')"

mkdir -p "${ROOT_DIR}/zlocal/artifacts/worktree-server/tmp"
export TMPDIR="${ROOT_DIR}/zlocal/artifacts/worktree-server/tmp"

# Turbopack uses native watching through the sandbox's com.apple.FSEvents access.
# Keep polling exports for compatible consumers; they do not make Turbopack poll.
export WATCHPACK_POLLING=true
export CHOKIDAR_USEPOLLING=true

# Raise the descriptor limit only ever upward. Setting it unconditionally lowers
# it wherever the shell is already generous.
OPEN_FILE_LIMIT="$(ulimit -n)"
if [[ "${OPEN_FILE_LIMIT}" != "unlimited" && "${OPEN_FILE_LIMIT}" -lt 10240 ]]; then
  ulimit -n 10240 2>/dev/null || true
fi

echo "[worktree] Starting Next.js on http://localhost:${PORT}"

# Bind loopback explicitly so Next does not call os.networkInterfaces, which
# crashes under the agent sandbox. Background child + trap, not `exec`, so
# cleanup still runs when the shell is terminated.
"${ROOT_DIR}/node_modules/.bin/next" dev -H 127.0.0.1 -p "${PORT}" &
NEXT_PID=$!
verification_register "${NEXT_PID}" next
OWNER_TOKEN="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))")"
node - "${OWNER_FILE}" "${ROOT_DIR}" "${PORT}" "$$" "${NEXT_PID}" "${OWNER_TOKEN}" "${WORKTREE_RUN_ID}" <<'NODE'
const fs = require("node:fs");
const [file, root, port, wrapperPid, childPid, token, runId] = process.argv.slice(2);
const temporary = `${file}.${wrapperPid}.tmp`;
fs.writeFileSync(temporary, JSON.stringify({role: "worktree", root, port: Number(port), wrapperPid: Number(wrapperPid), childPid: Number(childPid), token, runId, startedAt: new Date().toISOString()}), {mode: 0o600});
try {
  fs.linkSync(temporary, file);
} finally {
  fs.unlinkSync(temporary);
}
NODE

watch_for_stop_request &
STOP_WATCHER_PID=$!

wait "${NEXT_PID}"
