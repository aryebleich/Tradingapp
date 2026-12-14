#!/bin/bash
# Finds the backup server (SEC-09) for the workflows (oracle.yml server: backup, oracle-standby.yml):
# its address and the SSH key it accepts. Runs on the GitHub runner, never on a server.
#   1. ORACLE_STANDBY_HOST ($B) with each key: the backup's own (ORACLE_STANDBY_SSH_KEY), then the main
#      server's (ORACLE_SSH_KEY). A backup made by oracle-backup-vm.yml uses the main server's key.
#   2. When that fails and Oracle API keys are there (OCI_CONFIG, OCI_API_KEY), the public IP of the
#      running instance named $BACKUP_NAME (default brightolio-backup), so a recreated backup with a new IP
#      keeps working before the variable is updated (the run warns to update it).
# Prints the address; the working key is copied to $OUT_KEY. Exit 1 when nothing answers. Secrets are
# never printed.
set -u
OUT_KEY="${OUT_KEY:?OUT_KEY: where to put the working key}"
BACKUP_NAME="${BACKUP_NAME:-brightolio-backup}"
mkdir -p ~/.ssh && chmod 700 ~/.ssh
cands=()
for n in KEY_STANDBY KEY_MAIN; do
  v="${!n:-}"; [ -n "$v" ] || continue
  f="$HOME/.ssh/cand-$n"; printf '%s\n' "$v" | tr -d '\r' > "$f"; chmod 600 "$f"
  ssh-keygen -y -f "$f" >/dev/null 2>&1 && cands+=("$f")
done
trap 'rm -f "$HOME"/.ssh/cand-* "$HOME/.oci/key.pem" "$HOME/.oci/config"' EXIT
[ ${#cands[@]} -gt 0 ] || { echo "No valid SSH key in ORACLE_STANDBY_SSH_KEY or ORACLE_SSH_KEY" >&2; exit 1; }

try() {
  local f
  for f in "${cands[@]}"; do
    if ssh -i "$f" -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=12 -o IdentitiesOnly=yes ubuntu@"$1" true 2>/dev/null; then
      cp "$f" "$OUT_KEY" && chmod 600 "$OUT_KEY"
      [ "$f" = "$HOME/.ssh/cand-KEY_MAIN" ] && [ -n "${KEY_STANDBY:-}" ] && echo "::notice::The backup accepts the main server's key; the secret ORACLE_STANDBY_SSH_KEY is not used and can be deleted." >&2
      echo "$1"; return 0
    fi
  done
  return 1
}

[ -n "${B:-}" ] && try "$B" && exit 0
[ -n "${OCI_CONFIG:-}" ] && [ -n "${OCI_API_KEY:-}" ] || { echo "The backup at ${B:-?} does not accept either key, and there are no Oracle API keys to look it up." >&2; exit 1; }

echo "Looking up the backup's address through Oracle's API" >&2
mkdir -p ~/.oci && chmod 700 ~/.oci
printf '%s\n' "$OCI_API_KEY" | tr -d '\r' > ~/.oci/key.pem && chmod 600 ~/.oci/key.pem
printf '%s\n' "$OCI_CONFIG" | tr -d '\r' | grep -v '^key_file' > ~/.oci/config
grep -q '^\[DEFAULT\]' ~/.oci/config || sed -i '1i [DEFAULT]' ~/.oci/config
echo "key_file=$HOME/.oci/key.pem" >> ~/.oci/config && chmod 600 ~/.oci/config
command -v oci >/dev/null || pip install -q oci-cli >/dev/null 2>&1
T=$(grep '^tenancy=' ~/.oci/config | cut -d= -f2)
for C in "$T" $(oci iam compartment list --compartment-id "$T" --compartment-id-in-subtree true --all --query 'data[?"lifecycle-state"==`ACTIVE`].id' --raw-output 2>/dev/null | tr -d '[]",'); do
  for I in $(oci compute instance list --compartment-id "$C" --lifecycle-state RUNNING --display-name "$BACKUP_NAME" --all --query 'data[].id' --raw-output 2>/dev/null | tr -d '[]",'); do
    ip=$(oci compute instance list-vnics --instance-id "$I" --query 'data[0]."public-ip"' --raw-output 2>/dev/null)
    [ -n "$ip" ] && [ "$ip" != null ] && [ "$ip" != "${A:-}" ] || continue
    for _ in 1 2 3 4 5 6 7 8; do try "$ip" && { echo "::warning::The backup server is now at $ip. Update the variable ORACLE_STANDBY_HOST to $ip (GitHub → Settings → Secrets and variables → Actions → Variables)." >&2; exit 0; }; sleep 15; done
  done
done
echo "No running instance named $BACKUP_NAME accepts either key." >&2
exit 1
