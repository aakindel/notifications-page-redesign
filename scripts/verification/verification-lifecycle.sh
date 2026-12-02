# Shared bounded shutdown for maintained agent/E2E wrappers.
verification_register() {
  # The calling shell owns its direct children; nothing else tracks them.
  return 0
}
verification_stop() {
  [[ -n "${1:-}" ]] || return 0
  # This shell still owns the direct child. No retained numeric PID is used here.
  kill "$1" 2>/dev/null || true
  local deadline=$((SECONDS + 20))
  while kill -0 "$1" 2>/dev/null && ((SECONDS < deadline)); do
    if ((SECONDS >= deadline - 5)); then kill -KILL "$1" 2>/dev/null || true; fi
    sleep 0.1
  done
  ! kill -0 "$1" 2>/dev/null
}
