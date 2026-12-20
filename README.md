# Central Macatuba - Status

SDK em JavaScript e TypeScript para consultar o estado público dos serviços da Central Macatuba.

> **Estado:** em planejamento. O pacote `@centralmacatuba/status` ainda não foi publicado; o código será extraído da implementação atual da CLI da Central Macatuba.

## Fontes de dados

- Upptime dos repositórios `centralmacatuba/status` e `centralmacatuba/status-host` (`.upptimerc.yml` e `history/*.yml`).
- WebSocket Monitor (`websocket.centralmacatuba.qzz.io`).

A SDK lê e agrega o estado já publicado por essas fontes; ela não sonda os serviços diretamente. Dado ausente ou desatualizado é reportado como desconhecido (`unknown`), não como indisponibilidade.

## Princípios

- Zero dependências de runtime.
- `fetch` injetável, funcionando em Node.js e em Cloudflare Workers.
- Consumidores previstos: CLI e bots do Discord e do Telegram da Central Macatuba.

A Central Macatuba é um projeto independente desenvolvido pelo Desenvolvedor EE (DevEE), sem vínculo com a Prefeitura Municipal de Macatuba.
