# @centralmacatuba/status

## 0.1.0

### Minor Changes

- 5a2efc4: Primeira versão da SDK de status: leitura e agregação do estado público dos serviços da Central Macatuba a partir do Upptime (`centralmacatuba/status` e `status-host`) e do WebSocket Monitor, com parsers puros, `fetch` injetável, timeout/cancelamento e semântica `unknown`/`stale` por fonte: amostra datada velha do monitor vira `unknown`, enquanto o `lastUpdated` do Upptime é exposto como `stateSince` (última mudança de estado, não última checagem), sem desatualizar estado estável só pela idade.

## Não lançado

- SDK inicial em preparação; a primeira versão publicada será a `0.1.0`, gerada pelo fluxo de Changesets a partir do changeset `minor` incluído neste repositório.
