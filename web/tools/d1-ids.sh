# Sourced, never run: `. tools/d1-ids.sh; owd_d1_ids <staging|production> || exit 1` (from the repo root, under op run).
# The one D1 id lookup for tools/stage.sh and tools/deploy.sh. The ids are looked up by name with the deploy token and
# never stored or printed (call 57). It exports OWD_D1_ID_STAGING and OWD_D1_ID:
#   - the stage being built strictly: any failed lookup, or an id that is not a UUID, stops;
#   - the other stage leniently: d1-id exit 3 (no such database yet, e.g. production before Gate G) is skipped quietly; any
#     other failure, or an id that is not a UUID, stops. Its id is still exported when it exists, so check-stage,
#     mask-ids and tracked-ids know both.
# Written for bash 3.2. Called after `||`, where set -e is off, so every failure returns explicitly.
owd_d1_uuid() { [[ "$1" =~ ^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$ ]]; }
owd_d1_ids() {
  local stage="${1:-}" name var other ovar id rc err
  if [ "$stage" = production ]; then
    name=onewishdubplate-room; var=OWD_D1_ID; other=onewishdubplate-room-staging; ovar=OWD_D1_ID_STAGING
  else
    name=onewishdubplate-room-staging; var=OWD_D1_ID_STAGING; other=onewishdubplate-room; ovar=OWD_D1_ID
  fi
  rc=0; id="$(node tools/cf-api.ts d1-id "$name")" || rc=$?
  if [ "$rc" -ne 0 ]; then echo "the lookup of $name failed (d1-id exit $rc)" >&2; return 1; fi
  owd_d1_uuid "$id" || { echo "the id looked up for $name is not a UUID" >&2; return 1; }
  export "$var=$id"
  err="$(mktemp)" || return 1
  rc=0; id="$(node tools/cf-api.ts d1-id "$other" 2>"$err")" || rc=$?
  if [ "$rc" -eq 0 ]; then
    rm -f "$err"
    owd_d1_uuid "$id" || { echo "the id looked up for $other is not a UUID" >&2; return 1; }
    export "$ovar=$id"
  elif [ "$rc" -eq 3 ]; then
    rm -f "$err"
  else
    cat "$err" >&2; rm -f "$err"
    echo "the lookup of $other failed (d1-id exit $rc)" >&2; return 1
  fi
}
