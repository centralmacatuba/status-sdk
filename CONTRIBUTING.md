# Como contribuir

Obrigado pelo interesse em contribuir com a SDK `@centralmacatuba/status`, que
lê o estado público dos serviços da Central Macatuba — projeto independente
desenvolvido por Desenvolvedor EE (DevEE), sem vínculo com a Prefeitura
Municipal de Macatuba.

Para vulnerabilidades, não abra uma issue pública: siga a
[política de segurança](SECURITY.md).

## Pré-requisitos

- Node.js 18 ou superior (o desenvolvimento usa a versão 22);
- pnpm 12.12.1, a versão fixada em `packageManager` no `package.json`
  (por exemplo, via Corepack: `corepack enable`).

## Preparando o ambiente

```bash
git clone https://github.com/central-macatuba/status-sdk.git
cd status-sdk
pnpm install --frozen-lockfile
```

## Comandos principais

| Comando | O que faz |
| --- | --- |
| `pnpm test` | Testes unitários com `fetch` mockado, sem rede viva (Vitest) |
| `pnpm typecheck` | Verificação de tipos |
| `pnpm build` | Compila ESM, CommonJS e declarações (tsup) |
| `bash test/package-consumer.sh` | Consumo do tarball empacotado em ESM, CommonJS, NodeNext e Node16 |

Antes de abrir um pull request, rode pelo menos `pnpm typecheck` e `pnpm test`.

## Fontes de dados e semântica

A SDK lê apenas documentos públicos já publicados: `.upptimerc.yml` e
`history/<slug>.yml` dos repositórios `central-macatuba/status` e
`central-macatuba/status-host`, e os documentos JSON do WebSocket Monitor.
Ela não sonda os serviços diretamente.

Semântica que não deve regredir:

- dado ausente, inválido ou desatualizado é `unknown` com `stale: true`,
  nunca indisponibilidade;
- URLs injetadas no Upptime por secret nunca são expostas;
- documentos do monitor são validados antes do uso, com limite de tamanho;
- zero dependências de runtime e `fetch` injetável, para rodar igual em
  Node.js e Cloudflare Workers.

## Mudanças que afetam quem usa o pacote

Toda mudança visível para consumidores (novo recurso, correção de
comportamento, quebra de compatibilidade) precisa de um changeset:
execute `pnpm changeset` e inclua o arquivo gerado no PR.
