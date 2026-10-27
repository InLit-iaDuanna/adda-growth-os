#!/bin/bash
# Reviewed repository script; no remote install scripts, no floating images.
set -euo pipefail
release="${1:?absolute release directory required}"
[[ "$release" == /opt/adda-demo/releases/* ]] || { echo 'unexpected release directory' >&2; exit 1; }
test -f "$release/dist/apps/web/src/server.js"
test -f "$release/dist/apps/worker/src/index.js"

node_version=22.23.3
node_sha256=df450af89261115ef9f9e3830c3eeb2cc9213b63c720b1af623cb5dcbe2e02de
node_directory="/opt/adda-demo/runtime/node-v${node_version}-linux-x64"
if [[ ! -x "$node_directory/bin/node" ]]; then
    install -d -m 755 /opt/adda-demo/runtime
    download="$(mktemp -d /opt/adda-demo/runtime/download-XXXXXX)"
    curl --noproxy '*' --fail --silent --show-error --location --max-time 180 \
        "https://nodejs.org/dist/v${node_version}/node-v${node_version}-linux-x64.tar.xz" \
        -o "$download/node.tar.xz"
    printf '%s  %s\n' "$node_sha256" "$download/node.tar.xz" | sha256sum --check --status
    tar -xJf "$download/node.tar.xz" -C /opt/adda-demo/runtime
    rm -rf "$download"
fi
test "$("$node_directory/bin/node" --version)" = "v${node_version}"
ln -sfn "$node_directory" /opt/adda-demo/node

if ! id adda-demo >/dev/null 2>&1; then
    useradd --system --home-dir /var/lib/adda-demo --shell /usr/sbin/nologin adda-demo
fi
install -d -o adda-demo -g adda-demo -m 700 /var/lib/adda-demo
install -d -m 700 /opt/adda-demo/backups
if [[ -f /var/lib/adda-demo/demo-db.json ]]; then
    # Keep an exact pre-upgrade copy; never overwrite a previous backup.
    cp -p /var/lib/adda-demo/demo-db.json "/opt/adda-demo/backups/pre-deploy-$(date -u +%Y%m%dT%H%M%SZ).json"
fi
"$node_directory/bin/node" "$release/deploy/bootstrap-demo.cjs"
chown -R adda-demo:adda-demo /var/lib/adda-demo

if [[ -L /opt/adda-demo/current ]]; then
    readlink -f /opt/adda-demo/current > /opt/adda-demo/previous-release
fi
ln -sfn "$release" /opt/adda-demo/current
install -m 644 "$release/deploy/adda-demo-web.service" /etc/systemd/system/adda-demo-web.service
install -m 644 "$release/deploy/adda-demo-worker.service" /etc/systemd/system/adda-demo-worker.service
install -m 644 "$release/deploy/adda-demo.nginx.conf" /etc/nginx/conf.d/adda-demo.conf
# Domain entry: HTTP (with ACME webroot) until a certificate exists, then HTTPS with redirect.
install -d -m 755 /var/www/adda-acme
if [[ -f /etc/letsencrypt/live/adda.suiwu.ai/fullchain.pem ]]; then
    install -m 644 "$release/deploy/adda-domain-https.nginx.conf" /etc/nginx/conf.d/adda-domain.conf
else
    install -m 644 "$release/deploy/adda-domain-http.nginx.conf" /etc/nginx/conf.d/adda-domain.conf
fi
nginx -t
systemctl daemon-reload
systemctl enable adda-demo-web.service adda-demo-worker.service
systemctl restart adda-demo-web.service adda-demo-worker.service
systemctl reload nginx
systemctl is-active adda-demo-web.service adda-demo-worker.service
