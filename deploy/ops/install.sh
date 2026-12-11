#!/usr/bin/env bash
# Installs the restricted operations channel on the VPS (docs/VPS_OPS_RUNNER.md). Run by the OWNER
# as root, once, after a separate approval:   bash install.sh <main-commit-sha>
# It downloads the four files at that commit, refuses any whose sha256 differs from the reviewed
# values below, creates the unprivileged dailybot-ops user (NOT in the docker group), installs one
# sudoers rule, creates two keys that can only run their gate (full gate, and the read-only gate), and self-tests. It changes no container,
# compose project, firewall or sshd setting; it only prints the sshd settings that matter.
set -euo pipefail
umask 022
COMMIT=${1:-}
[ "$(id -u)" = 0 ] || { echo "run as root"; exit 1; }
printf '%s' "$COMMIT" | grep -Eq '^[0-9a-f]{40}$' || { echo "usage: bash install.sh <40-char main commit sha>"; exit 1; }

# Reviewed file hashes (test/vpsOps.test.ts checks they match the files in this commit).
SHA_GATE=41fcd0311a4faa587c22b3787de96c6ae0dfe116ae62898dcfb357eaae771615
SHA_RUNNER=ebf7ebe12389a86ec787d337591499de0952bb494f9007542c0c2773451a68ce
SHA_GATE_READ=1c53cb43ec71add20d95f065f3f8b00cac0fdc2a1a01d21970431bcb0d89536c
SHA_SUDOERS=645eb6c329ca508f196417d58866ad6f0527162ae2552592e488659ca8b7ee51

U=dailybot-ops
KEY=/root/dailybot-ops-key
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
base="https://raw.githubusercontent.com/aliercankonus/DailyBot/$COMMIT/deploy/ops"
for f in dailybot-ops-gate dailybot-ops-gate-read dailybot-ops sudoers.dailybot-ops; do
  curl -fsSL --max-time 60 -o "$T/$f" "$base/$f"
done
check() { got=$(sha256sum "$T/$1" | cut -d' ' -f1); [ "$got" = "$2" ] || { echo "STOP: $1 sha256 $got != reviewed $2"; exit 1; }; echo "sha256 OK $1"; }
check dailybot-ops-gate "$SHA_GATE"
check dailybot-ops-gate-read "$SHA_GATE_READ"
check dailybot-ops "$SHA_RUNNER"
check sudoers.dailybot-ops "$SHA_SUDOERS"

if id "$U" >/dev/null 2>&1; then
  [ "$(getent passwd "$U" | cut -d: -f6,7)" = "/home/$U:/bin/sh" ] || { echo "STOP: existing user $U has another home or shell"; exit 1; }
else
  useradd --system --create-home --home-dir "/home/$U" --shell /bin/sh "$U"
fi
if id -nG "$U" | tr ' ' '\n' | grep -qx -e root -e docker -e sudo -e wheel -e adm -e disk -e lxd -e shadow; then echo "STOP: $U is in a privileged group"; exit 1; fi

install -o root -g root -m 0755 "$T/dailybot-ops-gate" /usr/local/sbin/dailybot-ops-gate
install -o root -g root -m 0755 "$T/dailybot-ops-gate-read" /usr/local/sbin/dailybot-ops-gate-read
install -o root -g root -m 0755 "$T/dailybot-ops" /usr/local/sbin/dailybot-ops
visudo -cf "$T/sudoers.dailybot-ops" >/dev/null
install -o root -g root -m 0440 "$T/sudoers.dailybot-ops" /etc/sudoers.d/dailybot-ops
visudo -c >/dev/null
touch /var/log/dailybot-ops.log; chmod 600 /var/log/dailybot-ops.log

# Home, .ssh and authorized_keys are root-owned: the user cannot drop the restrict/command options.
chown root:root "/home/$U"; chmod 755 "/home/$U"
install -o root -g root -m 0755 -d "/home/$U/.ssh"
# Exactly two restricted lines: the full key (vps-ops, owner approval per run) and the read key
# (vps-read; its own gate file allows read-only operations only; owner 2026-12-11). Any older or planted line is dropped. On a
# re-run the existing public keys are kept, so the GitHub secrets stay valid.
AK="/home/$U/.ssh/authorized_keys"
RKEY=/root/dailybot-ops-read-key
keyof() { # $1 private key path, $2 comment of its authorized_keys line
  # Order (review U1-04): the key already in authorized_keys wins (its GitHub secret works), then an
  # existing .pub, then the public half of an existing private key, and only then a new key.
  local p=""
  [ -s "$AK" ] && p=$(grep -E " $2\$" "$AK" | grep -o 'ssh-ed25519 [A-Za-z0-9+/=]*' | head -n 1 || true)
  [ -z "$p" ] && [ -f "$1.pub" ] && p=$(cut -d' ' -f1-2 "$1.pub")
  [ -z "$p" ] && [ -f "$1" ] && p=$(ssh-keygen -y -f "$1" 2>/dev/null | cut -d' ' -f1-2 || true)
  if [ -z "$p" ] && [ ! -e "$1" ]; then ssh-keygen -q -t ed25519 -N '' -C "$2" -f "$1" </dev/null; p=$(cut -d' ' -f1-2 "$1.pub"); fi
  printf '%s' "$p"
}
pub=$(keyof "$KEY" dailybot-ops-github)
rpub=$(keyof "$RKEY" dailybot-ops-read)
for k in "$pub" "$rpub"; do printf '%s' "$k" | grep -Eq '^ssh-ed25519 [A-Za-z0-9+/=]+$' || { echo "STOP: a key could not be read or created"; exit 1; }; done
[ "$pub" != "$rpub" ] || { echo "STOP: full and read key are the same"; exit 1; }
{ printf 'restrict,command="/usr/local/sbin/dailybot-ops-gate" %s dailybot-ops-github\n' "$pub"
  printf 'restrict,command="/usr/local/sbin/dailybot-ops-gate-read" %s dailybot-ops-read\n' "$rpub"; } >"$AK"
chown root:root "/home/$U/.ssh/authorized_keys"; chmod 644 "/home/$U/.ssh/authorized_keys"

echo "--- self-test"
out=$(sudo -u "$U" env SSH_ORIGINAL_COMMAND='status; id' /usr/local/sbin/dailybot-ops-gate 2>&1 || true)
case "$out" in *DENIED*) echo "deny test OK";; *) echo "STOP: injection was not denied"; exit 1;; esac
for c in gc-deploy 'status; id'; do
  out=$(sudo -u "$U" env SSH_ORIGINAL_COMMAND="$c" /usr/local/sbin/dailybot-ops-gate-read 2>&1 || true)
  case "$out" in *DENIED*) ;; *) echo "STOP: read gate did not deny a changing or injected operation"; exit 1;; esac
done
echo "read gate deny test OK"
if sudo -u "$U" sudo -n /bin/true 2>/dev/null; then echo "STOP: $U can run other commands with sudo"; exit 1; fi
echo "sudo scope OK"
sudo -u "$U" env SSH_ORIGINAL_COMMAND=status /usr/local/sbin/dailybot-ops-gate | tail -n 3

echo "--- sshd (read only; nothing changed)"
sshd -T 2>/dev/null | grep -Ei '^(port|pubkeyauthentication|allowusers|allowgroups|denyusers|authorizedkeysfile) ' || true
echo "--- for GitHub (environments vps-ops and vps-ops-read)"
echo "VPS_OPS_HOST: $(hostname -I | awk '{print $1}')"
echo "VPS_OPS_KNOWN_HOSTS line: $(hostname -I | awk '{print $1}') $(cut -d' ' -f1-2 /etc/ssh/ssh_host_ed25519_key.pub)"
ssh-keygen -lf "$AK" 2>/dev/null | sed 's/^/key fingerprint: /'
for k in "$KEY:VPS_OPS_SSH_KEY (environment vps-ops)" "$RKEY:VPS_READ_SSH_KEY (environment vps-ops-read)"; do
  f=${k%%:*}
  if [ -f "$f" ]; then echo "NEXT: show the private key with  cat $f  , paste it into the GitHub secret ${k#*:}, then delete it:  shred -u $f"; else echo "private key $f already removed; its GitHub secret stays valid"; fi
done
echo "RESULT: INSTALL OK"
