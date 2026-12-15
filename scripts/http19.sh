set -eu
NODE_OPTIONS=--require=./scripts/loopback19.cjs NEXT_TELEMETRY_DISABLED=1 node_modules/.bin/next start -H 127.0.0.1 -p 3201 >/tmp/next19.log 2>&1 & pid=$!
trap 'kill $pid' EXIT
sleep 1
for route in / /studio /storefront /api/manifest /api/registry /api/owner/health /api/idea-forge/jobs /api/idea-forge/scheduler; do
 curl --noproxy '*' -sS --max-time 35 -o /tmp/smoke19 -w "$route %{http_code}\n" "http://127.0.0.1:3201$route"
 if [ "$route" = /api/registry ]; then node -e 'let a=JSON.parse(require("fs").readFileSync("/tmp/smoke19")).apps;console.log("registry entries",a.length,"unique",new Set(a.map(i=>i.id)).size)';fi
done
node_modules/.bin/playwright test -c playwright.slb10519.config.cjs "$@"
