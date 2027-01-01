---
name: centralmacatuba-status
description: Check whether Central Macatuba public services are up with the @centralmacatuba/status SDK (Upptime and WebSocket Monitor), including state semantics.
---

# Central Macatuba - Status

Use the published `@centralmacatuba/status` SDK to answer whether Central Macatuba public services are up. The SDK reads already-published monitoring data; it does not probe services directly and needs no API key.

Central Macatuba is an independent project by Desenvolvedor EE (DevEE), with no link to the Prefeitura Municipal de Macatuba. Its SOS module is not an emergency service: emergencies go to 190, 193 or 192.

## Install

```sh
pnpm add @centralmacatuba/status@0.1.0
```

Node.js 18 or newer, or any runtime with a global `fetch` (for example Cloudflare Workers). Zero runtime dependencies; ESM and CommonJS with TypeScript types. Pin the exact version, as the project's own consumers (CLI, Telegram and Discord bots) do.

## Check services

```ts
import {
  fetchMonitorServices,
  fetchUpptimeServices,
  overallServiceState,
} from "@centralmacatuba/status";

// Upptime groups: "core" (general, without Mcraft), "host", "mcraft", "all".
// Read failures become unknown/stale items instead of rejecting.
const upptime = await fetchUpptimeServices("all");

// WebSocket Monitor services, already normalized.
// Rejects if the monitor publishes no valid document on any base.
const monitor = await fetchMonitorServices();

const services = [...upptime, ...monitor];
console.log(overallServiceState(services)); // worst state present
for (const service of services) {
  console.log(service.id, service.state, service.stale ? "(stale)" : "");
}
```

To check one service, filter by `id` or use `filterServices(services, "forum")` (accent-insensitive text filter over id/name/url).

## Sources

| Source | Covers |
| --- | --- |
| Upptime `centralmacatuba/status` | General services and Mcraft |
| Upptime `centralmacatuba/status-host` | HOST services |
| WebSocket Monitor `websocket.centralmacatuba.qzz.io` | Mcraft relays and protocols |

## State semantics — read before reporting

States are `operational`, `degraded`, `down`, `maintenance`, `unknown` and `disabled`. Report them faithfully:

- `unknown` with `stale: true` means missing or invalid data — **never report it as downtime**.
- Freshness is per source. The WebSocket Monitor timestamps each check (`checkedAt`) and declares sample validity (`staleAfterMs`); an old sample becomes `unknown`/`stale`.
- Upptime only records state changes: its timestamp is exposed as `stateSince` (since when the service is in this state), and an old `operational` stays `operational` — age alone does not stale it. If the Upptime workflow stops, the state freezes; source liveness is checked separately.
- `disabled` is a monitor intentionally switched off: not stale, not an outage, and it does not drag the overall state.
- `checkedAt` is only set for the monitor; `stateSince` only for Upptime. `responseTimeMs`, `uptimePercent` and `reason` are present when the source provides them. URLs injected into Upptime via secret are never exposed.

## Options

Network functions accept injectable `fetch`, cancellation and timeout:

```ts
const services = await fetchUpptimeServices("core", {
  fetch: myFetch,            // default: global fetch
  signal: controller.signal, // caller AbortSignal
  timeoutMs: 5_000,          // default: 10_000 per request
  now: Date.now(),           // reference clock for stale computation
});
```

The monitor also accepts alternative HTTPS bases, tried in order: `fetchMonitorServices({ monitorBaseUrls: ["https://monitor.example.dev/data"] })`.

Pure parsers are exported for documents already in hand: `parseUpptimeSites`, `parseUpptimeHistory`, `isMcraftUpptimeSite`, `isMonitorStatusDocument`, plus `fetchMonitorDocument(name)` for raw monitor documents (`status`, `history`, `incidents`).

## Limits

- Public data only: do not use this skill to reach private or administrative APIs, secrets or internal infrastructure.
- The SDK has no logs, reads no environment variables and imposes no cache or notifications; presentation is the consumer's decision.
- This SDK is separate from `@centralmacatuba/api`, the OpenAPI contract client: status does not come from the API, and the packages version independently.
