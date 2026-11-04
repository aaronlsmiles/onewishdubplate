#!/usr/bin/env bash
# Usage: tools/deploy.sh <staging|production>   (call deploy-staging.sh or deploy-production.sh)
# Stage under op run, scan from this repo, deploy, then check the live stage. The deploy token's op references
# live in the private hub (ENV_OP); this repo never holds one. Not run before D5.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
stage="${1:-}"
case "$stage" in staging|production) ;; *) echo "usage: tools/deploy.sh <staging|production>" >&2; exit 2 ;; esac
if [ "$stage" = production ] && [ "${GO_LIVE:-}" != yes ]; then
  echo "refusing: production is public; set GO_LIVE=yes only with Aaron's word (Gate G)" >&2; exit 2
fi
hub="${OWD_HUB:-$here/../../..}"
# The deploy env (split at D5): Cloudflare and Access values, caps and the kill switch only; the model keys never reach the build.
env_op="${ENV_OP:-$hub/tools/onewishdubplate-deploy.env.op}"
[ -f "$env_op" ] || { echo "missing $env_op (the deploy token's op references)" >&2; exit 2; }
cd "$here"
scan_paths=(dist src public tools e2e wrangler.example.jsonc)
# A scan path that does not exist would be skipped silently, so check them all (dist/ once it is built).
require_paths() { local p; for p in "$@"; do [ -e "$p" ] || { echo "scan path missing: $p" >&2; exit 2; }; done; }
require_paths "${scan_paths[@]:1}"
op run --env-file="$env_op" -- tools/stage.sh "$stage"
require_paths dist
# The scan reads .scan-baseline from the current repo's root: run it from this repo, never from the hub.
"$hub/tools/scan-identifiers.sh" "${scan_paths[@]}"
# No --env: the build already fixed the environment, and wrangler deploys the config .wrangler/deploy/config.json
# points at (dist/server/wrangler.json). Its output goes through the identifier mask, inside op run so the values
# are in the environment; pipefail keeps wrangler's exit code. Both D1 ids are looked up (and checked to be UUIDs)
# and exported first, so the mask hides them if wrangler prints them.
op run --env-file="$env_op" -- bash -o pipefail -c '
  set -eu
  # Both D1 ids (tools/d1-ids.sh): this stage'"'"'s strictly, the other'"'"'s when it exists, so the mask and
  # tracked-ids know both.
  . tools/d1-ids.sh
  owd_d1_ids "$1" || exit 1
  # dist/ must be the build for this stage: a leftover e2e or other-stage build would deploy under the wrong name.
  if [ "$1" = production ]; then want=onewishdubplate; else want=onewishdubplate-staging; fi
  got="$(node -e '"'"'process.stdout.write(String(JSON.parse(require("fs").readFileSync("dist/server/wrangler.json", "utf8")).name))'"'"')"
  [ "$got" = "$want" ] || { echo "dist/ is not the staged build" >&2; exit 1; }
  # No real id (account, D1, audiences; the team host is public) may sit in a tracked file, the index or the history of
  # this repo or the hub ($2): the identifier scan has no pattern for their shapes. It names the repo only, never the value.
  node tools/tracked-ids.ts .. "$2"
  npx wrangler deploy 2>&1 | node tools/mask-ids.ts
' _ "$stage" "$hub"
op run --env-file="$env_op" -- tools/verify-live.sh "$stage"
