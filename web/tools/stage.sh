#!/usr/bin/env bash
# Usage: tools/stage.sh <staging|production>   (under op run, via tools/deploy.sh)
# One build per stage: Astro's Cloudflare plugin fixes the Worker environment at build time, so staging is
# built with CLOUDFLARE_ENV=staging and production with it unset. Generates wrangler.stage.jsonc, builds with the
# adapter pointed at it, then checks dist/ and dry-runs `wrangler deploy` to validate the config.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
stage="${1:-}"
case "$stage" in staging|production) ;; *) echo "usage: tools/stage.sh <staging|production>" >&2; exit 2 ;; esac
cd "$here"
# Both D1 ids are looked up by name with the deploy token and never stored (F5 call 57): this stage's strictly (a missing
# database stops the stage), the other's when it exists (tools/d1-ids.sh).
. tools/d1-ids.sh
owd_d1_ids "$stage" || exit 1
# A leftover local-build switch must never reach a stage build (F5 call 53): PUBLIC_OWD_STAGE is set to the stage below.
unset OWD_WRANGLER_CONFIG
node tools/gen-wrangler.ts
rm -rf dist .wrangler/deploy
if [ "$stage" = staging ]; then export CLOUDFLARE_ENV=staging; else unset CLOUDFLARE_ENV; fi
OWD_WRANGLER_CONFIG=wrangler.stage.jsonc PUBLIC_OWD_STAGE="$stage" npx astro build
# check-stage reads OWD_DIST (a test hook); a leftover value must not point the gate at another build.
unset OWD_DIST
node tools/check-stage.ts "$stage"
# Validate the generated config the way a deploy would, without deploying or needing a token. wrangler prints
# its bindings table with var values (TEAM_DOMAIN, POLICY_AUD), so its output goes through the identifier mask;
# pipefail keeps wrangler's exit code. The outdir is removed on exit.
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
npx wrangler deploy --dry-run --outdir "$out" 2>&1 | node tools/mask-ids.ts
