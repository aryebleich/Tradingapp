#!/usr/bin/env bash
# The backup server, driven from GitHub Actions (.github/workflows/oracle-standby.yml); the server side is
# deploy/vm/migrate.sh, the app side src/admin/replica.js. MIGRATION_ORACLE.md "The backup server".
#
# Two Oracle Always Free servers: $A (ORACLE_HOST, HOST_ID oracle) and $B (ORACLE_STANDBY_HOST, HOST_ID
# oracle-2). Which one is the main server is read from the servers (the backup copy has REPLICA=1 in its
# .env), so nothing has to be renamed after a switch.
#   status    both servers: role, health, the last copy, where the main address points
#   sync      an encrypted copy of the main server's database to the backup server (every 30 minutes)
#   switch    planned: the main server stops (demoted: no visitors, no jobs), a final copy, the backup
#             promoted. No data is lost; the site is away until the main address points at the new server
#   failover  the main server is down: the backup is promoted from its last copy (up to ~30 minutes old).
#             The old main server is demoted if it can be reached; when it comes back by itself it sees the
#             main address answered by the other server and runs no jobs (src/admin/hosting.js)
# Needs A, B and the SSH keys in KA and KB (files). Never prints a secret: the servers use their own .env.
set -euo pipefail
ACTION=${1:-status}
: "${A:?ORACLE_HOST}" "${B:?ORACLE_STANDBY_HOST}"
SITE=${SITE:-app.brightolio.com}
KA=${KA:-$HOME/.ssh/oracle-a}; KB=${KB:-$HOME/.ssh/oracle-b}

id_of() { if [ "$1" = "$A" ]; then echo oracle; else echo oracle-2; fi; }
key_of() { if [ "$1" = "$A" ]; then echo "$KA"; else echo "$KB"; fi; }
url_of() { echo "https://$(echo "$1" | tr . -).sslip.io"; }  # a server's own direct address
OPTS=(-o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=15 -o ServerAliveCountMax=8)
sshx() { local h=$1; shift; ssh -i "$(key_of "$h")" "${OPTS[@]}" ubuntu@"$h" "$@"; }
# A migrate.sh step on a server, with the scripts from this commit (copied to /tmp by prep).
vm() { local h=$1; shift; sshx "$h" sudo env RESTORE=/tmp/restore.sh bash /tmp/migrate.sh "$@"; }
prep() { scp -q -i "$(key_of "$1")" "${OPTS[@]}" deploy/vm/migrate.sh deploy/vm/restore.sh ubuntu@"$1":/tmp/ 2>/dev/null; }
# main, backup, new (not set up yet: Actions → Oracle server setup) or down (no SSH).
role() { local r; r=$(sshx "$1" 'E=/opt/brightfolio/.env; if ! sudo test -f "$E"; then echo new; elif sudo grep -q "^REPLICA=1" "$E"; then echo backup; else echo main; fi' 2>/dev/null) || r=down; echo "${r:-down}"; }
copied() { sshx "$1" 'sudo cat /opt/brightfolio/data/replica.json 2>/dev/null' 2>/dev/null || true; }
dns() { dig +short "$SITE" A 2>/dev/null | grep -E '^[0-9]+(\.[0-9]+){3}$' | tail -1 || true; }
out() { printf '%s\n' "$*"; if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then printf '%s\n\n' "$*" >> "$GITHUB_STEP_SUMMARY"; fi; }
fail() { echo "::error::$*"; out "**Failed:** $*"; exit 1; }

RA=down; RB=down
prep "$A" && RA=$(role "$A")
prep "$B" && RB=$(role "$B")
for r in "$RA:$A" "$RB:$B"; do [ "${r%%:*}" = new ] && out "${r#*:} is not set up yet: Actions → Oracle server setup → server: backup."; done
[ "$RA" = new ] && RA=down
[ "$RB" = new ] && RB=down
D=$(dns)
out "Servers: $A ($(id_of "$A")) is **$RA**, $B ($(id_of "$B")) is **$RB**; $SITE points at ${D:-?}."

MAIN=""; BACK=""
case "$RA/$RB" in
  main/backup|main/down) MAIN=$A; [ "$RB" = backup ] && BACK=$B ;;
  backup/main|down/main) MAIN=$B; [ "$RA" = backup ] && BACK=$A ;;
  backup/down) BACK=$A ;;
  down/backup) BACK=$B ;;
  main/main)
    # Two main servers (an old one came back after a failover): the one the main address does not reach
    # becomes the backup copy. Its own database is kept once by the next copy (migrate.sh demote).
    if [ "$D" = "$A" ]; then MAIN=$A; BACK=$B; elif [ "$D" = "$B" ]; then MAIN=$B; BACK=$A; else fail "Both servers are main servers and $SITE points at neither; demote one by hand (migrate.sh demote)."; fi
    out "Both servers were main servers: $BACK is not reached by $SITE, so it becomes the backup copy."
    vm "$BACK" demote ;;
  backup/backup) [ "$ACTION" = status ] || fail "Both servers are backup copies, so nothing is the main server. Promote the one with the newest copy: Actions → Oracle backup server → failover." ;;
  *) [ "$ACTION" = status ] || fail "Neither server can be reached over SSH." ;;
esac

promote() { # promote <host>: the backup becomes the main server; then the main address must point at it
  local h=$1
  vm "$h" promote
  local now; now=$(dns)
  if [ "$now" = "$h" ]; then out "$SITE already points at $h."; return 0; fi
  out "**Next: point $SITE at $h.** DNS: an A record \`${SITE%%.*}\` → \`$h\` (DNS only), replacing ${now:-the old address}. Until then visitors still reach the old server, which now shows the backup-server page, and the new main server runs no jobs. (Automatic when Cloudflare DNS is set up with CLOUDFLARE_API_TOKEN.)"
  if [ -n "${GH_TOKEN:-}" ] && [ -n "${GITHUB_REPOSITORY:-}" ]; then
    gh api "repos/$GITHUB_REPOSITORY/issues" -f title="Point $SITE at the new main server $h" \
      -f body="The backup server was promoted by the Oracle backup server workflow ($ACTION). Change the DNS record of $SITE: an A record to $h (DNS only), replacing ${now:-the old address}. Check with: dig +short $SITE. Then Actions → Oracle backup server → status." >/dev/null \
      && out "An issue was opened with the DNS change." || true
  fi
}

case "$ACTION" in
  status)
    for h in "$A" "$B"; do
      echo "--- $h ($(id_of "$h"))"
      curl -fsS --max-time 15 "$(url_of "$h")/healthz" || echo "no answer on $(url_of "$h")"; echo
      c=$(copied "$h"); [ -n "$c" ] && out "Last copy on $h: $c"
    done
    curl -fsS --max-time 15 "https://$SITE/healthz" >/dev/null && out "$SITE answers." || out "$SITE does not answer."
    ;;
  sync)
    [ -n "$MAIN" ] || fail "No main server answers over SSH. If $SITE is down too, run failover."
    [ -n "$BACK" ] || fail "The backup server cannot be reached over SSH ($( [ "$MAIN" = "$A" ] && echo "$B" || echo "$A"))."
    [ "$D" = "$BACK" ] && fail "$SITE points at the backup copy ($BACK), which turns visitors away. Point it at $MAIN, or run switch."
    vm "$MAIN" snapshot-out | vm "$BACK" snapshot-in || fail "The copy from $MAIN to $BACK failed (the backup kept its previous copy)."
    vm "$MAIN" register-backup "$(id_of "$BACK")" "$(url_of "$BACK")" >/dev/null || true
    out "Copied $MAIN → $BACK: $(copied "$BACK")"
    ;;
  switch)
    [ "${CONFIRM:-}" = SWITCH ] || fail "Type SWITCH in the confirm box to switch servers."
    [ -n "$MAIN" ] && [ -n "$BACK" ] || fail "A planned switch needs both servers up (main $MAIN, backup $BACK). Use failover when the main server is down."
    out "Switching: $MAIN stops (demoted), a final copy goes to $BACK, then $BACK becomes the main server."
    vm "$MAIN" demote
    if ! { vm "$MAIN" snapshot-out final | vm "$BACK" snapshot-in; }; then
      out "The final copy failed: $MAIN goes back to being the main server."; vm "$MAIN" promote || true
      fail "Switch undone; nothing changed for visitors after $MAIN restarts."
    fi
    promote "$BACK"
    ;;
  failover)
    [ "${CONFIRM:-}" = FAILOVER ] || fail "Type FAILOVER in the confirm box to promote the backup server."
    [ -n "$BACK" ] || fail "There is no backup server to promote (both: $RA / $RB)."
    out "Failover: $BACK becomes the main server from its last copy: $(copied "$BACK")"
    if [ -n "$MAIN" ]; then vm "$MAIN" demote && out "The old main server $MAIN answered and is now the backup copy." || out "Could not demote $MAIN; it will stop its jobs by itself once $SITE points elsewhere."
    else out "The old main server cannot be reached; when it comes back it runs no jobs while $SITE points elsewhere, and the next sync makes it the backup copy."; fi
    promote "$BACK"
    ;;
  *) fail "Unknown action: $ACTION" ;;
esac
