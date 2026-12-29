#!/usr/bin/env bash
# Sets up Brightolio on a fresh Ubuntu 24.04 server (Oracle Cloud Always Free ARM VM, or any VM).
# Run once:  curl -fsSL https://raw.githubusercontent.com/aryebleich/Tradingapp/main/deploy/vm/setup.sh -o setup.sh   then   sudo bash setup.sh auto
# What it does:
#   - security: firewall (only SSH, HTTP, HTTPS), SSH by key only, fail2ban, automatic security
#     updates (with reboots at 4 AM when needed), a non-root app user
#   - the app in Docker (read-only, no extra privileges), restarted automatically
#   - Caddy in front with free automatic HTTPS (Let's Encrypt) and HTTP/3
#   - auto-deploy: every 2 minutes it checks GitHub; a new commit on main is built and swapped in
# Settings (keys, DATABASE_URL, HOST_ID=oracle ...) go in /opt/brightfolio/.env (chmod 600).
set -euo pipefail
DOMAIN="${1:-auto}"
# "auto": this server's public IPv4 address as a free name, e.g. 129-146-12-34.sslip.io
if [ "$DOMAIN" = "auto" ]; then
  IP=""
  for u in https://api.ipify.org https://ipv4.icanhazip.com https://ifconfig.me/ip https://checkip.amazonaws.com; do
    IP=$(curl -4fsS --max-time 10 "$u" 2>/dev/null | tr -d '[:space:]' || true)
    echo "$IP" | grep -Eq '^[0-9]{1,3}(\.[0-9]{1,3}){3}$' && break; IP=""
  done
  [ -n "$IP" ] || { echo "Could not find this server's public address. Run again with it, e.g.: sudo bash setup.sh 129-146-12-34.sslip.io" >&2; exit 1; }
  DOMAIN="$(echo "$IP" | tr . -).sslip.io"
  echo "Public address: $IP  ->  https://$DOMAIN"
fi
case "$DOMAIN" in *:*|.sslip.io|-*) echo "That does not look like a domain: $DOMAIN (use the server's IPv4 address with dashes, e.g. 129-146-12-34.sslip.io)" >&2; exit 1;; esac
REPO="${2:-aryebleich/Tradingapp}"
APP=/opt/brightfolio
# The one address visitors use (a setting: APP_DOMAIN in .env later). The server's own name ($DOMAIN) stays for direct checks.
APP_DOMAIN="${APP_DOMAIN:-app.brightolio.com}"

echo "== System updates and basics"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y && apt-get upgrade -y
apt-get install -y --no-install-recommends ca-certificates curl git ufw fail2ban unattended-upgrades docker.io docker-compose-v2 debian-keyring debian-archive-keyring apt-transport-https gnupg sqlite3

echo "== Automatic security updates"
cat >/etc/apt/apt.conf.d/52brightfolio <<'EOF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
# Caddy (all HTTPS) comes from its own package source, which Ubuntu's automatic updates skip unless it is named here.
echo 'Unattended-Upgrade::Origins-Pattern:: "site=dl.cloudsmith.io";' >/etc/apt/apt.conf.d/53brightolio-caddy

echo "== Firewall: SSH, HTTP, HTTPS only"
ufw default deny incoming && ufw default allow outgoing
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp
ufw --force enable
# Oracle images also filter with iptables, ending in a REJECT rule: the web ports must come first.
# Any older copies of these rules (possibly placed after the REJECT) are removed, then put on top.
# shellcheck disable=SC2086 # the spec is split into protocol and port on purpose
for spec in "tcp 80" "tcp 443" "udp 443"; do set -- $spec
  while iptables -D INPUT -p "$1" --dport "$2" -j ACCEPT 2>/dev/null; do :; done
  iptables -I INPUT 1 -p "$1" --dport "$2" -j ACCEPT
done
(command -v netfilter-persistent >/dev/null && netfilter-persistent save >/dev/null 2>&1) || true

echo "== SSH: keys only, no root login"
sed -i -E 's/^#?PasswordAuthentication .*/PasswordAuthentication no/; s/^#?PermitRootLogin .*/PermitRootLogin no/; s/^#?KbdInteractiveAuthentication .*/KbdInteractiveAuthentication no/' /etc/ssh/sshd_config
systemctl reload ssh || systemctl reload sshd || true
systemctl enable --now fail2ban

echo "== Caddy (automatic HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi
# The Caddy site file: APP_DOMAIN is the one address (automatic HTTPS). The server's own sslip name
# keeps its certificate, and its visitors are sent to APP_DOMAIN, except the paths the server itself
# and its workflows use (health, readiness, metrics, internal calls, webhooks, sign-in returns and the
# load test, which carries its own header). Its bare IPv4 address answers over HTTP with the same redirect.
# Kept identical in deploy/vm/setup.sh and deploy/vm/migrate.sh (migrate.sh is copied to the server alone).
caddy_site() { # caddy_site APP_DOMAIN SSLIP_NAME [IPV4]
  local app="$1" sslip="$2" ip="${3:-}"
  {
    cat <<CADDY
$app {
	encode zstd gzip
	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains"
		-Server
	}
	import /etc/caddy/brightolio-app.caddy
}
$sslip {
	encode zstd gzip
	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains"
		-Server
	}
	@visitor {
		method GET HEAD
		not path /healthz /healthz/* /readyz /readyz/* /metrics /metrics/* /internal/* /hook/* /webhooks/* /api/webhooks/* /twilio/* /oauth/* /api/v1/hook/*
		not header x-qp-loadtest *
		not header x-edge-secret *
	}
	redir @visitor https://$app{uri} permanent
	import /etc/caddy/brightolio-app.caddy
}
CADDY
    if [ -n "$ip" ]; then printf 'http://%s {\n\tredir https://%s{uri} permanent\n}\n' "$ip" "$app"; fi
  }
}

IPV4=""; case "$DOMAIN" in *.sslip.io) IPV4="$(echo "${DOMAIN%.sslip.io}" | tr - .)";; esac
# The app's code first: the site file imports how Caddy reaches the app (deploy/vm/caddy-app.caddy), so a
# new server has it before Caddy checks the settings (update.sh keeps it current afterwards).
id brightfolio >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin brightfolio
usermod -aG docker brightfolio
mkdir -p "$APP" && chown brightfolio:brightfolio "$APP"
[ -d "$APP/src/.git" ] || sudo -u brightfolio git clone --depth 1 "https://github.com/$REPO.git" "$APP/src"
[ -f /etc/caddy/brightolio-app.caddy ] || cp "$APP/src/deploy/vm/caddy-app.caddy" /etc/caddy/brightolio-app.caddy
caddy_site "$APP_DOMAIN" "$DOMAIN" "$IPV4" > /etc/caddy/Caddyfile
# Check the settings first, then (re)start; a start that fails shows Caddy's own reason.
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl enable caddy
if ! systemctl restart caddy; then journalctl -u caddy --no-pager -n 25; echo "Caddy did not start (reason above)." >&2; exit 1; fi

echo "== The app"
if [ ! -f "$APP/.env" ]; then
  cat >"$APP/.env" <<EOF
# Brightolio settings for this server. Copy your keys here (Admin → Keys → Download .env helps).
NODE_ENV=production
PORT=3000
HOST_ID=oracle
PUBLIC_URL=https://$APP_DOMAIN
APP_DOMAIN=$APP_DOMAIN
PUBLIC_ORIGINS=https://$APP_DOMAIN,https://aryebleich.github.io
DB_FILE=/app/data/quantpocket.db
PERSISTENT_DISK=1
# ENCRYPTION_KEY=...          (the same as on your other servers, or saved keys cannot be read)
# EDGE_SECRET=...             (when the Cloudflare edge is in front)
EOF
  chmod 600 "$APP/.env"; chown brightfolio:brightfolio "$APP/.env"
fi
cp "$APP/src/deploy/vm/compose.yml" "$APP/compose.yml"
cp "$APP/src/deploy/vm/update.sh" /usr/local/bin/brightfolio-update && chmod 755 /usr/local/bin/brightfolio-update

echo "== Auto-deploy every 2 minutes"
cat >/etc/systemd/system/brightfolio-update.service <<'EOF'
[Unit]
Description=Brightolio: deploy the newest commit on main
[Service]
Type=oneshot
ExecStart=/usr/local/bin/brightfolio-update
EOF
cat >/etc/systemd/system/brightfolio-update.timer <<'EOF'
[Unit]
Description=Brightolio: check GitHub for a new version every 2 minutes
[Timer]
OnBootSec=30s
OnUnitActiveSec=2min
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload && systemctl enable --now brightfolio-update.timer
FORCE=1 /usr/local/bin/brightfolio-update || echo "(The app starts once $APP/.env has your settings; that is the next step.)"

echo
echo "Done. Open https://$DOMAIN/healthz . Next: fill in $APP/.env (DATABASE_URL, ENCRYPTION_KEY and your keys),"
echo "then run: sudo FORCE=1 brightfolio-update . Add this server in Admin → Hosting with id 'oracle'."
