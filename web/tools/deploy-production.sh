#!/usr/bin/env bash
# PUBLIC production deploy of onewishdubplate.studionephele.com (Gate G). Only with Aaron's word: GO_LIVE=yes tools/deploy-production.sh
set -euo pipefail
[ "${GO_LIVE:-}" = yes ] || { echo "refusing: production is public; set GO_LIVE=yes only with Aaron's word (Gate G)" >&2; exit 2; }
# Until Gate G the whole production host is behind Access (call 73): verify-live checks it as staging. Gate G sets
# OWD_WHOLE_HOST= (empty) to check the public home page instead.
export OWD_WHOLE_HOST="${OWD_WHOLE_HOST-1}"
exec "$(cd "$(dirname "$0")" && pwd)/deploy.sh" production
