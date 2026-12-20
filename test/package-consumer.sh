#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT

cd "$ROOT_DIR"
npm pack --ignore-scripts --pack-destination "$TEMP_DIR" >/dev/null
TARBALL="$(find "$TEMP_DIR" -maxdepth 1 -name '*.tgz' -print -quit)"

if [[ -z "$TARBALL" ]]; then
  echo "O tarball da SDK não foi gerado." >&2
  exit 1
fi

CONSUMER_DIR="$TEMP_DIR/consumer"
mkdir -p "$CONSUMER_DIR"
cd "$CONSUMER_DIR"
npm init -y >/dev/null
npm install --ignore-scripts --no-audit --no-fund "$TARBALL" >/dev/null

node --input-type=module <<'JS'
import {
  fetchMonitorServices,
  fetchUpptimeServices,
  overallServiceState,
  parseUpptimeSites,
} from "@centralmacatuba/status";

const sites = parseUpptimeSites("sites:\n  - name: Exemplo\n    url: https://example.test\n    slug: exemplo\n");
if (sites.length !== 1 || typeof fetchUpptimeServices !== "function" ||
    typeof fetchMonitorServices !== "function" || overallServiceState([]) !== "unknown") {
  throw new Error("A exportação ESM da SDK não corresponde à interface pública esperada.");
}
JS

node <<'JS'
const { fetchUpptimeServices, overallServiceState, parseUpptimeSites } = require("@centralmacatuba/status");

const sites = parseUpptimeSites("sites:\n  - name: Exemplo\n    url: https://example.test\n    slug: exemplo\n");
if (sites.length !== 1 || typeof fetchUpptimeServices !== "function" ||
    overallServiceState([]) !== "unknown") {
  throw new Error("A exportação CommonJS da SDK não corresponde à interface pública esperada.");
}
JS

cat > consumer.mts <<'TS'
import { fetchUpptimeServices, type PublicServiceStatus } from "@centralmacatuba/status";

const pending: Promise<PublicServiceStatus[]> = fetchUpptimeServices("all", { timeoutMs: 5_000 });
void pending;
TS

cat > consumer.cts <<'TS'
import { fetchMonitorServices, type PublicServiceStatus } from "@centralmacatuba/status";

const pending: Promise<PublicServiceStatus[]> = fetchMonitorServices();
void pending;
TS

for resolution in NodeNext Node16; do
  "$ROOT_DIR/node_modules/.bin/tsc" \
    --noEmit \
    --strict \
    --skipLibCheck \
    --target ES2022 \
    --lib ES2022,DOM \
    --module "$resolution" \
    --moduleResolution "$resolution" \
    consumer.mts consumer.cts
done

echo "Consumo ESM, CommonJS, NodeNext e Node16 validado."
