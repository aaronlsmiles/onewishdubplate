#!/usr/bin/env bash
# Staging deploy: staging-onewishdubplate.studionephele.com, behind Cloudflare Access (Aaron only), noindex throughout.
set -euo pipefail
exec "$(cd "$(dirname "$0")" && pwd)/deploy.sh" staging
