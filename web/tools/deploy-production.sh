#!/usr/bin/env bash
# PUBLIC production deploy of onewishdubplate.studionephele.com (Gate G). Only with Aaron's word: GO_LIVE=yes tools/deploy-production.sh
set -euo pipefail
[ "${GO_LIVE:-}" = yes ] || { echo "refusing: production is public; set GO_LIVE=yes only with Aaron's word (Gate G)" >&2; exit 2; }
exec "$(cd "$(dirname "$0")" && pwd)/deploy.sh" production
