#!/usr/bin/env bash
# Stop only the wrapper that owns this checkout's worktree server.
# HTTP health is not required, and no fallback signals listeners by port.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
cd "$ROOT_DIR"
STOP_FILE="${ROOT_DIR}/zlocal/.worktree-server-stop"
OWNER_FILE="${ROOT_DIR}/zlocal/.worktree-server.json"
if [[ ! -e "${OWNER_FILE}" && ! -L "${OWNER_FILE}" ]]; then
  if [[ -d "${ROOT_DIR}/zlocal/.worktree-server-start.lock" ]]; then
    echo "Worktree startup lock remains without an owner. Inspect it; nothing was stopped." >&2
    exit 1
  fi
  echo "No worktree server recorded."
  exit 0
fi
TOKEN="$(node - "${ROOT_DIR}" "${OWNER_FILE}" <<'NODE'
const fs = require("node:fs");
const [root, file] = process.argv.slice(2);
try {
  const local = `${root}/zlocal`;
  if (!fs.lstatSync(local).isDirectory() || fs.realpathSync(local) !== local || !fs.lstatSync(file).isFile()) throw new Error();
  const owner = JSON.parse(fs.readFileSync(file, "utf8"));
  if (owner.role !== "worktree" || owner.root !== root || !Number.isInteger(owner.port) || owner.port < 3300 || owner.port > 3349 || ![owner.wrapperPid, owner.childPid].every(pid => Number.isInteger(pid) && pid > 0) || typeof owner.token !== "string" || !/^[a-f0-9]{64}$/i.test(owner.token) || typeof owner.runId !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(owner.runId)) throw new Error();
  process.stdout.write(owner.token);
} catch {
  console.error("Worktree server record does not match this checkout or the 3300–3349 range. Nothing was stopped.");
  process.exit(1);
}
NODE
)"
TEMPORARY="${STOP_FILE}.$$.tmp"
trap 'rm -f "${TEMPORARY}"' EXIT
(umask 077; set -o noclobber; printf '%s\n' "${TOKEN}" > "${TEMPORARY}")
mv "${TEMPORARY}" "${STOP_FILE}"
for _ in $(seq 1 60); do
  if [[ ! -e "${OWNER_FILE}" && ! -L "${OWNER_FILE}" && ! -d "${ROOT_DIR}/zlocal/.worktree-server-start.lock" ]]; then
    echo "Owned worktree server stopped."
    exit 0
  fi
  sleep 0.5
done
echo "Owned worktree wrapper did not respond. Records retained for inspection; no listener was signalled." >&2
exit 1
