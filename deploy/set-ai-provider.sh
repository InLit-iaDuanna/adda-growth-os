#!/bin/bash
# Switch the hosted demo between the offline template provider and the logged-in CodeBuddy CLI.
# Run as root on the demo server. Only edits AI/CodeBuddy lines in /etc/adda-demo.env; external writes stay disabled.
set -euo pipefail
mode="${1:?usage: set-ai-provider.sh offline|codebuddy [model]}"
model="${2:-deepseek-v4.1-flash}"
env_file=/etc/adda-demo.env
bin=/opt/adda-demo/codebuddy/node_modules/.bin/codebuddy
[[ "$model" =~ ^[A-Za-z0-9._-]{1,80}$ ]] || { echo 'invalid model id' >&2; exit 1; }
grep -qx 'LIVE_EXTERNAL_WRITES=false' "$env_file" || { echo 'refusing: external writes are not disabled' >&2; exit 1; }
next="$(mktemp "${env_file}.XXXXXX")"
grep -v -E '^(AI_PROVIDER|CODEBUDDY_[A-Z_]+)=' "$env_file" > "$next"
case "$mode" in
    offline) echo 'AI_PROVIDER=deterministic_offline' >> "$next" ;;
    codebuddy)
        test -x "$bin"
        printf '%s\n' 'AI_PROVIDER=codebuddy_cli' 'CODEBUDDY_TRANSPORT=cli' "CODEBUDDY_BIN=$bin" "CODEBUDDY_MODEL=$model" \
            'CODEBUDDY_EFFORT=max' 'CODEBUDDY_AUTOCOMPACT=1m' 'CODEBUDDY_TIMEOUT_MS=300000' 'CODEBUDDY_MAX_OUTPUT_BYTES=10000000' >> "$next" ;;
    *) rm -f "$next"; echo 'mode must be offline or codebuddy' >&2; exit 1 ;;
esac
chmod 600 "$next"
mv "$next" "$env_file"
systemctl restart adda-demo-web.service adda-demo-worker.service
systemctl is-active adda-demo-web.service adda-demo-worker.service
