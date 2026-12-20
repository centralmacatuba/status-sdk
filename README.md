# Central Macatuba - Status

SDK em JavaScript e TypeScript para consultar o estado público dos serviços da Central Macatuba.

> **Estado:** desenvolvimento inicial. A primeira versão estável (`0.1.0`) ainda não foi publicada; os comandos de instalação abaixo só funcionarão depois dessa publicação.

A Central Macatuba é um projeto independente desenvolvido pelo Desenvolvedor EE (DevEE), sem vínculo com a Prefeitura Municipal de Macatuba.

## O que a SDK faz

Ela lê e agrega o estado **já publicado** pelas fontes oficiais de monitoramento; não sonda os serviços diretamente:

- **Upptime** dos repositórios `centralmacatuba/status` (serviços gerais e Mcraft) e `centralmacatuba/status-host` (HOST), via `.upptimerc.yml` e `history/*.yml` em `raw.githubusercontent.com`;
- **WebSocket Monitor** (`websocket.centralmacatuba.qzz.io`, com réplica em `centralmacatuba.github.io/websocket-monitor`).

Dado ausente ou inválido é reportado como estado `unknown` com `stale: true` — nunca como indisponibilidade. O frescor é por fonte: o WebSocket Monitor data cada checagem (`checkedAt`) e declara a validade da amostra (`staleAfterMs`), então amostra velha vira `unknown`/`stale`; o Upptime só registra mudança de estado, então o `lastUpdated` dele é exposto como `stateSince` (desde quando está neste estado) e um `up` antigo continua `operational` — idade, sozinha, não desatualiza. Se o workflow do Upptime parar, o estado congela: a vivacidade da fonte se confere à parte (resumo/gráficos diários, Actions). Monitor intencionalmente desligado no WebSocket Monitor é reportado como `disabled`, sem `stale`, e não arrasta o estado geral. Quem decide como apresentar isso é o consumidor.

Esta SDK é separada do [`@centralmacatuba/api`](https://github.com/centralmacatuba/api-sdk), que é o cliente do contrato OpenAPI da API pública: o status não vem da API, e os dois pacotes versionam de forma independente.

## Instalação

Após a publicação da `0.1.0`:

```sh
pnpm add @centralmacatuba/status
```

Também será possível usar `npm install @centralmacatuba/status` ou `yarn add @centralmacatuba/status`. O pacote também será publicado no GitHub Packages após a primeira publicação no npm Registry:

```ini
@centralmacatuba:registry=https://npm.pkg.github.com
```

Requisitos: Node.js 18 ou superior, ou um runtime com `fetch` global (por exemplo, Cloudflare Workers). Zero dependências de runtime; formatos ESM e CommonJS, com tipos TypeScript.

## Uso

```ts
import {
  fetchMonitorServices,
  fetchUpptimeServices,
  overallServiceState,
} from "@centralmacatuba/status";

// Grupos do Upptime: "core" (gerais, sem Mcraft), "host", "mcraft" ou "all".
// Falhas de leitura viram itens unknown/stale, sem rejeitar a promessa.
const upptime = await fetchUpptimeServices("all");

// Serviços do WebSocket Monitor já normalizados.
// Rejeita se o monitor não publicar um documento válido em nenhuma base.
const monitor = await fetchMonitorServices();

const services = [...upptime, ...monitor];
console.log(overallServiceState(services)); // pior estado presente
for (const service of services) {
  console.log(service.id, service.state, service.stale ? "(desatualizado)" : "");
}
```

### Opções de leitura

Todas as funções de rede aceitam opções com `fetch` injetável, cancelamento e timeout:

```ts
const services = await fetchUpptimeServices("core", {
  fetch: meuFetch,          // padrão: fetch global
  signal: controller.signal, // AbortSignal do chamador
  timeoutMs: 5_000,          // padrão: 10_000 por requisição
  now: Date.now(),           // relógio de referência para o cálculo de stale
});
```

O WebSocket Monitor aceita ainda bases alternativas HTTPS, tentadas em ordem:

```ts
const monitor = await fetchMonitorServices({
  monitorBaseUrls: ["https://monitor.exemplo.dev/data"],
});
```

### Parsers puros e documentos do monitor

Para quem já tem os documentos em mãos, os parsers são exportados sem rede:

```ts
import {
  fetchMonitorDocument,
  filterServices,
  isMonitorStatusDocument,
  parseUpptimeHistory,
  parseUpptimeSites,
} from "@centralmacatuba/status";

const sites = parseUpptimeSites(textoDoUpptimerc);
const status = parseUpptimeHistory(textoDoHistory, sites[0], "Central Macatuba Status");

const documento = await fetchMonitorDocument("incidents");
const filtrados = filterServices(services, "forum"); // sem sensibilidade a acentos
```

## Superfície pública

| Exportação | Descrição |
| --- | --- |
| `fetchUpptimeServices(group, options?)` | Monitores do Upptime por grupo (`core`/`host`/`mcraft`/`all`) |
| `fetchMonitorServices(options?)` | Serviços do WebSocket Monitor normalizados |
| `fetchMonitorDocument(name, validate?, options?)` | Documento bruto `status`/`history`/`incidents` validado |
| `parseUpptimeSites(document)` | Lista de monitores de um `.upptimerc.yml` |
| `parseUpptimeHistory(document, site, source, now?)` | Estado de um `history/<slug>.yml` |
| `isMcraftUpptimeSite(site)` | Classificação de monitor Mcraft |
| `isMonitorStatusDocument(value)` | Type guard do `status.json` (schemaVersion 1) |
| `overallServiceState(services)` | Pior estado presente |
| `filterServices(services, query)` | Filtro textual sem acentos |
| Tipos | `ServiceState`, `PublicServiceStatus`, `UpptimeSite`, `StatusGroup`, `StatusFetchOptions`, `MonitorFetchOptions`, `MonitorService`, `MonitorStatusDocument` |

Cada item de `PublicServiceStatus` traz `id`, `name`, `state`, `url`, `source`, `checkedAt` (última checagem, só no monitor), `stateSince` (desde quando neste estado, só no Upptime), `responseTimeMs`, `stale` e, quando aplicável, `uptimePercent` e `reason`. URLs injetadas no Upptime por secret nunca são expostas.

## Desenvolvimento

```bash
git clone https://github.com/centralmacatuba/status-sdk.git
cd status-sdk
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
```

Veja [CONTRIBUTING.md](CONTRIBUTING.md) e a [política de segurança](SECURITY.md).

## Licença

MIT — veja [LICENSE](LICENSE).
