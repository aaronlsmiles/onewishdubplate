#!/usr/bin/env bash
# Usage: tools/d1-migrate.sh <staging|production> [--create]
# Applies migrations/ to the stage's D1 with the deploy token; --create makes the database first if it is missing.
# Production only with GO_LIVE=yes (Gate G, on Aaron's word). Wrangler's output goes through the identifier mask.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
stage="${1:-}"
create="${2:-}"
case "$stage" in
  staging) name=onewishdubplate-room-staging; idvar=OWD_D1_ID_STAGING; envflag=(--env staging) ;;
  production) name=onewishdubplate-room; idvar=OWD_D1_ID; envflag=() ;;
  *) echo "usage: tools/d1-migrate.sh <staging|production> [--create]" >&2; exit 2 ;;
esac
case "$create" in ""|--create) ;; *) echo "usage: tools/d1-migrate.sh <staging|production> [--create]" >&2; exit 2 ;; esac
[ "$#" -le 2 ] || { echo "usage: tools/d1-migrate.sh <staging|production> [--create]" >&2; exit 2; }
if [ "$stage" = production ] && [ "${GO_LIVE:-}" != yes ]; then
  echo "refusing: the production D1 is created and migrated at Gate G (GO_LIVE=yes, on Aaron's word)" >&2; exit 2
fi
hub="${OWD_HUB:-$here/../../..}"
env_op="${ENV_OP:-$hub/tools/onewishdubplate.env.op}"
[ -f "$env_op" ] || { echo "missing $env_op (the deploy token's op references)" >&2; exit 2; }
cd "$here"
op run --env-file="$env_op" -- bash -o pipefail -c '
  set -eu
  name="$1"; create="$2"; idvar="$3"; shift 3
  # d1-id exits 0 found, 3 no such database, 1 any other failure: only a missing database may be created.
  rc=0; node tools/cf-api.ts d1-id "$name" >/dev/null || rc=$?
  if [ "$rc" = 3 ]; then
    [ "$create" = --create ] || { echo "no D1 database $name (run with --create)" >&2; exit 2; }
    node tools/cf-api.ts d1-create "$name"
  elif [ "$rc" != 0 ]; then
    exit "$rc"
  fi
  # Only the target database is looked up, strictly, and exported under its stage variable so the mask hides it.
  id="$(node tools/cf-api.ts d1-id "$name")"
  [[ "$id" =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$ ]] || { echo "the id looked up for $name is not a UUID" >&2; exit 1; }
  export "$idvar=$id"
  # A stray CLOUDFLARE_ENV would pick another environment than the --env this script passes.
  unset CLOUDFLARE_ENV
  node tools/gen-wrangler.ts
  # -c names the generated config, so a build'"'"'s .wrangler/deploy/config.json redirect is never followed.
  CI=1 npx wrangler d1 migrations apply "$name" --remote -c wrangler.stage.jsonc "$@" 2>&1 | node tools/mask-ids.ts
' _ "$name" "$create" "$idvar" "${envflag[@]+"${envflag[@]}"}"
