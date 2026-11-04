#!/usr/bin/env bash
# Usage (under op run with the deploy token): tools/verify-live.sh <staging|production>
# Staging: signed out, every path goes to Cloudflare Access. Production (run it only once Gate G has opened the host:
# until then the whole production host sits behind Access, as staging does): the home page is 200 and indexable (no
# X-Robots-Tag header, and no robots meta tag saying noindex in its HTML),
# and the room paths (odd spellings included) go to Access; //api/whoami, //room and /%72oom/ may instead be
# canonicalised (307/308) to exactly their one target on the same host, which is then probed and must reach Access.
# Both stages also send /room a forged
# Cf-Access-Jwt-Assertion header and a forged CF_Authorization cookie, which must still end at Access's login,
# never at the Worker. Both: each workers.dev host answers 404. Prints no identifier and no full URL from a
# response (a failing redirect shows its host only). Every check fails closed: anything unexpected is BAD.
# OWD_TEAM_DOMAIN (the Access team host or bare team name), when set, pins the redirect to that team.
set -uo pipefail
stage="${1:-}"
case "$stage" in staging) host=staging-onewishdubplate.studionephele.com ;; production) host=onewishdubplate.studionephele.com ;;
  *) echo "usage: tools/verify-live.sh <staging|production>" >&2; exit 2 ;; esac
: "${CLOUDFLARE_API_TOKEN:?run under op run}" "${CLOUDFLARE_ACCOUNT_ID:?run under op run}"
fail=0

cu() { curl -s --connect-timeout 5 --max-time 20 "$@"; }

# Access sends a signed-out visitor to https://<team>.cloudflareaccess.com/cdn-cgi/access/login/<host>?...
# <team> is one DNS label, so no '.', '?', '#', ':' or '@' can smuggle another host in front of the fixed suffix.
host_re="${host//./\\.}"
# Lower-cased first, as normTeamDomain does (bash 3.2 has no ${var,,}), so HTTPS:// is stripped too.
team="$(printf '%s' "${OWD_TEAM_DOMAIN:-}" | tr '[:upper:]' '[:lower:]')"; team="${team#https://}"; team="${team%%/*}"
if [ -n "$team" ]; then
  if [[ ! "$team" =~ ^[A-Za-z0-9.-]+$ ]]; then echo "BAD  OWD_TEAM_DOMAIN is not a host name"; exit 1; fi
  [[ "$team" == *.* ]] || team="$team.cloudflareaccess.com"
  access_re="^https://${team//./\\.}/cdn-cgi/access/login/${host_re}([/?]|\$)"
else
  access_re="^https://[A-Za-z0-9-]+\\.cloudflareaccess\\.com/cdn-cgi/access/login/${host_re}([/?]|\$)"
fi

# An odd spelling of a room path may be canonicalised before Access sees it: a 307 or 308 from the asset layer or the
# Worker, whichever answers first. Where it comes from doesn't matter; what matters is that its target is gated. So
# each spelling has its one expected target, a redirect must name exactly https://<this host><target> (no dot segment,
# no encoded slash, no query), and the target is then probed and must reach Access's login like any room path.
odd_target() { case "$1" in //api/whoami) printf /api/whoami ;; //room) printf /room ;; /%72oom/) printf /room/ ;; *) return 1 ;; esac; }

# probe URL [curl args...] -> prints "<code> <redirect>"; the extra curl arguments go before the URL, which stays the
# last argument. A 000 (no answer) is retried twice, 2 s apart, then returned as 000.
probe() {
  local out i
  for i in 1 2 3; do
    if out="$(cu -o /dev/null -w '%{http_code} %{redirect_url}' "${@:2}" "$1")" && [ "${out%% *}" != 000 ]; then
      printf '%s' "$out"; return 0
    fi
    [ "$i" -lt 3 ] && sleep 2
  done
  printf '000 '
}

# The host of a redirect target, or nothing; never the path or query.
host_of() {
  local u="$1"
  if [[ "$u" =~ ^[A-Za-z][A-Za-z0-9+.-]*://([^/?#]*) ]]; then printf '%s' "${BASH_REMATCH[1]##*@}"; fi
}

# is_access "<code> <redirect>": Access's login redirect (a 302 or 303 to this host's login on the team).
is_access() { local code="${1%% *}" loc="${1#* }"; { [ "$code" = 302 ] || [ "$code" = 303 ]; } && [[ "$loc" =~ $access_re ]]; }
# shown "<code> <redirect>": the code and the redirect's host only.
shown() { local h; h="$(host_of "${1#* }")"; printf '%s %s' "${1%% *}" "${h:-(no redirect)}"; }

# to_access PATH [HEADER [LABEL]]: the request must be sent to Access's login. With a header it carries that header (a
# forged Cf-Access-Jwt-Assertion or CF_Authorization cookie): only Access answers it, so anything but the Access
# redirect means the Worker was reached. A canonical redirect counts only signed out, for an odd spelling, to exactly
# its target, and only when the target then reaches Access.
to_access() {
  local out code loc target out2 what='signed out' extra=()
  if [ -n "${2:-}" ]; then extra=(-H "$2"); what="${3:-with a forged token}"; fi
  out="$(probe "https://$host$1" ${extra[@]+"${extra[@]}"})"; code="${out%% *}"; loc="${out#* }"
  if [ "$code" = 000 ]; then echo "BAD  $host$1 $what UNREACHABLE (inconclusive)"; fail=1; return; fi
  if is_access "$out"; then
    echo "OK   $host$1 $what -> Access ($code)"
  elif [ -z "${2:-}" ] && target="$(odd_target "$1")" && { [ "$code" = 307 ] || [ "$code" = 308 ]; } && [ "$loc" = "https://$host$target" ]; then
    out2="$(probe "https://$host$target")"
    if [ "${out2%% *}" = 000 ]; then echo "BAD  $host$1 $what -> canonical $target ($code) UNREACHABLE (inconclusive)"; fail=1
    elif is_access "$out2"; then echo "OK   $host$1 $what -> canonical $target ($code) -> Access (${out2%% *})"
    else echo "BAD  $host$1 $what -> canonical $target ($code) -> $(shown "$out2")"; fail=1; fi
  else
    echo "BAD  $host$1 $what -> $(shown "$out")"
    fail=1
  fi
}

# Before Gate G the whole production host sits behind Access (call 73), so it is checked as staging is:
# OWD_WHOLE_HOST=1 (deploy-production.sh sets it until Gate G) sends every path, the home page included, to Access.
case "${OWD_WHOLE_HOST:-}" in ""|1) ;; *) echo "OWD_WHOLE_HOST must be 1 or unset" >&2; exit 2 ;; esac
if [ "$stage" = staging ] || [ "${OWD_WHOLE_HOST:-}" = 1 ]; then
  for p in / /room /room/ /api/whoami //api/whoami /ROOM /%72oom/ /work/stilldrawn /nope; do to_access "$p"; done
  to_access /room 'Cf-Access-Jwt-Assertion: forged.token.value'
  to_access /room 'Cookie: CF_Authorization=forged.token.value' 'with a forged cookie'
else
  out="$(probe "https://$host/")"; code="${out%% *}"
  if [ "$code" = 000 ]; then echo "BAD  $host/ UNREACHABLE (inconclusive)"; fail=1
  elif hdrs="$(cu -I "https://$host/")"; then
    robots="$(printf '%s\n' "$hdrs" | grep -i '^x-robots-tag' || true)"
    if [ "$code" = 200 ] && [ -z "$robots" ]; then echo "OK   $host/ 200, indexable"; else echo "BAD  $host/ $code ${robots}"; fail=1; fi
  else
    echo "BAD  $host/ could not read the response headers"; fail=1
  fi
  # The page's own robots meta: a noindex in the HTML keeps it out of search as surely as the header would, and the
  # build adds one to every build but the production stage's (clearance check, 4 Nov). Fails closed: an empty body is no proof.
  # (No grep -q in a pipe: with pipefail an early exit would turn a match into a pass.)
  if [ "$code" = 200 ]; then
    if body="$(cu "https://$host/")" && [ -n "$body" ]; then
      metas="$(printf '%s' "$body" | tr '\n\r' '  ' | grep -Eio '<meta[^>]*>' || true)"
      noindex="$(printf '%s\n' "$metas" | grep -Ei 'name=["'"'"']?robots' | grep -i noindex || true)"
      if [ -n "$noindex" ]; then echo "BAD  $host/ has a robots meta tag saying noindex"; fail=1
      else echo "OK   $host/ has no noindex robots meta tag"; fi
    else
      echo "BAD  $host/ could not read the page body"; fail=1
    fi
  fi
  for p in /room /room/ /api/whoami //api/whoami //room /ROOM /%72oom/; do to_access "$p"; done
  to_access /room 'Cf-Access-Jwt-Assertion: forged.token.value'
  to_access /room 'Cookie: CF_Authorization=forged.token.value' 'with a forged cookie'
fi

# The account's workers.dev subdomain. The token and URL go to curl on stdin, so neither appears in argv.
# Only a successful HTTP call whose JSON says success:true counts; anything else is ERROR (BAD).
api="$(printf 'header = "Authorization: Bearer %s"\nurl = "https://api.cloudflare.com/client/v4/accounts/%s/workers/subdomain"\n' \
  "$CLOUDFLARE_API_TOKEN" "$CLOUDFLARE_ACCOUNT_ID" | cu --fail --config -)" || api=""
sub="$(printf '%s' "$api" | python3 -c '
import json, re, sys
try:
    d = json.load(sys.stdin)
    if d.get("success") is not True:
        raise ValueError("not successful")
    s = (d.get("result") or {}).get("subdomain") or ""
    if s and not re.fullmatch(r"[A-Za-z0-9-]+", s):
        raise ValueError("odd subdomain")
    print("SUB:" + s)
except Exception:
    print("ERROR")
' 2>/dev/null)" || sub=ERROR
case "$sub" in
  SUB:) echo "OK   the account has no workers.dev subdomain, so no workers.dev host exists" ;;
  SUB:*)
    sub="${sub#SUB:}"
    for name in onewishdubplate onewishdubplate-staging; do
      out="$(probe "https://$name.$sub.workers.dev/")"; code="${out%% *}"
      if [ "$code" = 404 ]; then echo "OK   $name.<subdomain>.workers.dev -> 404"
      elif [ "$code" = 000 ]; then echo "BAD  $name.<subdomain>.workers.dev UNREACHABLE (inconclusive)"; fail=1
      else echo "BAD  $name.<subdomain>.workers.dev -> $code"; fail=1; fi
    done ;;
  *) echo "BAD  could not read the account's workers.dev subdomain"; fail=1 ;;
esac
exit $fail
