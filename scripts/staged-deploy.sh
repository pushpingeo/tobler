#!/usr/bin/env bash
# A staged deploy (H6 step 3, 14 Dec): nothing serves anyone until it's been checked.
#   1. Upload the new version (`wrangler versions upload`): it takes no traffic. Secrets go in with it (--secrets-file),
#      added to the ones it inherits, so they're never changed while traffic is split.
#   2. Reach it before anyone else does: by its own preview address where the Worker has one (tobler-web,
#      tobler-web-beta, tobler-api-beta), or else by deploying it at 0% beside the old version at 100% and calling it
#      with a version override (tobler-api, which implements Durable Objects and so gets no preview address).
#   3. Run CHECK against it. If it fails, the old version keeps (or goes back to) 100% and this exits 1.
#   4. Promote it to 100% (`wrangler versions deploy`), then run AFTER against the live addresses. If that fails, roll
#      back to the old version and exit 1.
# Routes and custom domains aren't touched by versions: `wrangler triggers deploy` runs first, so a route or
# workers.dev/preview setting in the config is applied as a plain deploy would (that part isn't staged).
# A new Durable Object class (a migration) can't go up as a version: that deploy fails at step 1, the old version keeps
# serving, and it needs a plain `wrangler deploy` by hand.
#
# Environment:
#   ENV_NAME     "" for the top-level Worker, or a wrangler environment ("beta")
#   WORKER       the Worker's name (for the override header)
#   CHECK        command run against the new version; it sees VERSION, PREVIEW_URL (empty without one) and OVERRIDE
#                (the header value; empty with a preview address)
#   AFTER        command run once it serves (optional); sees VERSION
#   SECRETS      a secrets file to upload with the version (optional)
#   TAG, MESSAGE the version's tag and message (optional)
#   NEED_PREVIEW "yes": refuse to go on without a preview address (tobler-web: there's no override route for a page)
#   FORCE_FAIL   "yes": make CHECK fail on purpose after it runs (shows the old version stays serving)
# Run from the folder holding wrangler.toml.
set -euo pipefail
EF=(); [ -n "${ENV_NAME:-}" ] && EF=(--env "$ENV_NAME")
say() { echo; echo "== $1"; }
serving() { npx wrangler deployments status "${EF[@]}" --json 2>/dev/null | jq -c '[.versions[] | {version_id, percentage}]' || echo "(couldn't read)"; }

say "$WORKER: what serves now"
OLD=$(npx wrangler deployments status "${EF[@]}" --json | jq -r '[.versions[] | select(.percentage == 100) | .version_id][0] // empty')
[ -n "$OLD" ] || { echo "No single version at 100% for $WORKER: $(serving). Sort that out by hand first."; exit 1; }
echo "old: $OLD"

say "$WORKER: routes and workers.dev settings (not staged)"
npx wrangler triggers deploy "${EF[@]}"

say "$WORKER: upload the new version (no traffic)"
OUT=$(mktemp)
UP=(versions upload "${EF[@]}")
[ -n "${SECRETS:-}" ] && UP+=(--secrets-file "$SECRETS")
[ -n "${TAG:-}" ] && UP+=(--tag "$TAG")
[ -n "${MESSAGE:-}" ] && UP+=(--message "$MESSAGE")
WRANGLER_OUTPUT_FILE_PATH="$OUT" npx wrangler "${UP[@]}"
NEW=$(jq -r 'select(.type == "version-upload") | .version_id' "$OUT" | tail -1)
PREVIEW_URL=$(jq -r 'select(.type == "version-upload") | .preview_url // empty' "$OUT" | tail -1)
rm -f "$OUT"
[ -n "$NEW" ] || { echo "The upload gave no version id."; exit 1; }
echo "new: $NEW; preview address: ${PREVIEW_URL:-(none)}"

OVERRIDE=""
SPLIT=no
if [ -z "$PREVIEW_URL" ]; then
  if [ "${NEED_PREVIEW:-}" = yes ]; then echo "No preview address for $WORKER, so it can't be checked: not promoting. Still serving: $(serving)"; exit 1; fi
  say "$WORKER: the new version at 0% beside the old"
  npx wrangler versions deploy "${EF[@]}" "$OLD@100%" "$NEW@0%" --yes --message "staged: $NEW at 0% for its checks"
  SPLIT=yes
  OVERRIDE="$WORKER=\"$NEW\""
  sleep "${STAGE_WAIT:-20}"   # an override is ignored until the deployment has spread; the check retries and proves the version anyway
fi

say "$WORKER: check the new version before it serves anyone"
export VERSION="$NEW" PREVIEW_URL OVERRIDE
ok=yes
bash -c "$CHECK" || ok=no
if [ "${FORCE_FAIL:-}" = yes ]; then echo "FORCE_FAIL=yes: failing the check on purpose"; ok=no; fi
if [ "$ok" != yes ]; then
  [ "$SPLIT" = yes ] && npx wrangler versions deploy "${EF[@]}" "$OLD@100%" --yes --message "check failed for $NEW: $OLD stays"
  echo "CHECK FAILED: $NEW never served. Serving now: $(serving)"
  exit 1
fi

say "$WORKER: promote"
npx wrangler versions deploy "${EF[@]}" "$NEW@100%" --yes --message "checked: ${TAG:-$NEW}"

if [ -n "${AFTER:-}" ]; then
  say "$WORKER: check it live"
  sleep "${STAGE_WAIT:-15}"
  if ! bash -c "$AFTER"; then
    echo "The live check failed after promoting $NEW: rolling back to $OLD"
    npx wrangler rollback "${EF[@]}" "$OLD" --yes --message "live check failed for $NEW"
    echo "Serving now: $(serving)"
    exit 1
  fi
fi
echo "Serving now: $(serving)"
