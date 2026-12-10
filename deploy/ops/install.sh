#!/usr/bin/env bash
# Installs the restricted operations channel on the VPS (docs/VPS_OPS_RUNNER.md). Run by the OWNER
# as root, once, after a separate approval:   bash install.sh <main-commit-sha>
# It downloads the three files at that commit, refuses any whose sha256 differs from the reviewed
# values below, creates the unprivileged dailybot-ops user (NOT in the docker group), installs one
# sudoers rule, creates a key that can only run the gate, and self-tests. It changes no container,
# compose project, firewall or sshd setting; it only prints the sshd settings that matter.
set -euo pipefail
umask 022
COMMIT=${1:-}
[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }
printf '%s' "$COMMIT" | grep -Eq '^[0-9a-f]{40}$' || { echo "usage: bash install.sh <40-char main commit sha>"; exit 1; }

# Reviewed file hashes (test/vpsOps.test.ts checks they match the files in this commit).
SHA_GATE=c59a42244f3d0f9e2be23dae977881516da10c161c19b85085ad9ab7552615b5
SHA_RUNNER=dd125c42a53fbfe006b73584be722bafb77e768a5154f85e2bac0379879489f2
SHA_SUDOERS=82fced1e7b72243cde03788a1a1f9e555985cb58a63ace4808eaf007aa50fe21

U=dailybot-ops
KEY=/root/dailybot-ops-key
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
base="https://raw.githubusercontent.com/aliercankonus/DailyBot/$COMMIT/deploy/ops"
for f in dailybot-ops-gate dailybot-ops sudoers.dailybot-ops; do
  curl -fsSL --max-time 60 -o "$T/$f" "$base/$f"
done
check() { got=$(sha256sum "$T/$1" | cut -d' ' -f1); [ "$got" = "$2" ] || { echo "STOP: $1 sha256 $got != reviewed $2"; exit 1; }; echo "sha256 OK $1"; }
check dailybot-ops-gate "$SHA_GATE"
check dailybot-ops "$SHA_RUNNER"
check sudoers.dailybot-ops "$SHA_SUDOERS"

if id "$U" >/dev/null 2>&1; then
  [ "$(getent passwd "$U" | cut -d: -f6,7)" = "/home/$U:/bin/sh" ] || { echo "STOP: existing user $U has another home or shell"; exit 1; }
else
  useradd --system --create-home --home-dir "/home/$U" --shell /bin/sh "$U"
fi
if id -nG "$U" | tr ' ' '\n' | grep -qx -e root -e docker -e sudo -e wheel -e adm -e disk -e lxd -e shadow; then echo "STOP: $U is in a privileged group"; exit 1; fi

install -o root -g root -m 0755 "$T/dailybot-ops-gate" /usr/local/sbin/dailybot-ops-gate
install -o root -g root -m 0755 "$T/dailybot-ops" /usr/local/sbin/dailybot-ops
visudo -cf "$T/sudoers.dailybot-ops" >/dev/null
install -o root -g root -m 0440 "$T/sudoers.dailybot-ops" /etc/sudoers.d/dailybot-ops
visudo -c >/dev/null
touch /var/log/dailybot-ops.log; chmod 600 /var/log/dailybot-ops.log

# Home, .ssh and authorized_keys are root-owned: the user cannot drop the restrict/command options.
chown root:root "/home/$U"; chmod 755 "/home/$U"
install -o root -g root -m 0755 -d "/home/$U/.ssh"
# Always exactly ONE restricted line (an older or planted unrestricted line is dropped). On a re-run
# the existing public key is kept, so the GitHub secret stays valid.
AK="/home/$U/.ssh/authorized_keys"
pub=""
[ -f "$KEY.pub" ] && pub=$(cut -d' ' -f1-2 "$KEY.pub")
[ -z "$pub" ] && [ -s "$AK" ] && pub=$(grep -o 'ssh-ed25519 [A-Za-z0-9+/=]*' "$AK" | head -n 1 || true)
if [ -z "$pub" ]; then ssh-keygen -q -t ed25519 -N '' -C dailybot-ops-github -f "$KEY"; pub=$(cut -d' ' -f1-2 "$KEY.pub"); fi
printf 'restrict,command="/usr/local/sbin/dailybot-ops-gate" %s dailybot-ops-github\n' "$pub" >"$AK"
chown root:root "/home/$U/.ssh/authorized_keys"; chmod 644 "/home/$U/.ssh/authorized_keys"

echo "--- self-test"
out=$(sudo -u "$U" env SSH_ORIGINAL_COMMAND='status; id' /usr/local/sbin/dailybot-ops-gate 2>&1 || true)
case "$out" in *DENIED*) echo "deny test OK";; *) echo "STOP: injection was not denied"; exit 1;; esac
if sudo -u "$U" sudo -n /bin/true 2>/dev/null; then echo "STOP: $U can run other commands with sudo"; exit 1; fi
echo "sudo scope OK"
sudo -u "$U" env SSH_ORIGINAL_COMMAND=status /usr/local/sbin/dailybot-ops-gate | tail -n 3

echo "--- sshd (read only; nothing changed)"
sshd -T 2>/dev/null | grep -Ei '^(port|pubkeyauthentication|allowusers|allowgroups|denyusers|authorizedkeysfile) ' || true
echo "--- for GitHub (environment vps-ops)"
echo "VPS_OPS_KNOWN_HOSTS line: $(hostname -I | awk '{print $1}') $(cut -d' ' -f1-2 /etc/ssh/ssh_host_ed25519_key.pub)"
echo "key fingerprint: $(ssh-keygen -lf "$AK" 2>/dev/null | head -n 1)"
if [ -f "$KEY" ]; then echo "NEXT: show the private key with  cat $KEY  , paste it into the GitHub secret VPS_OPS_SSH_KEY, then delete it:  shred -u $KEY"; else echo "private key already removed; the GitHub secret stays valid"; fi
echo "RESULT: INSTALL OK"
