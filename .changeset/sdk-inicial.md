---
"@centralmacatuba/status": minor
---

Primeira versão da SDK de status: leitura e agregação do estado público dos serviços da Central Macatuba a partir do Upptime (`centralmacatuba/status` e `status-host`) e do WebSocket Monitor, com parsers puros, `fetch` injetável, timeout/cancelamento e semântica `unknown`/`stale` por fonte: amostra datada velha do monitor vira `unknown`, enquanto o `lastUpdated` do Upptime é exposto como `stateSince` (última mudança de estado, não última checagem), sem desatualizar estado estável só pela idade.
