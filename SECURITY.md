# Política de segurança

Este repositório contém a SDK JavaScript e TypeScript `@centralmacatuba/status`,
que lê o estado público dos serviços da Central Macatuba — projeto independente
desenvolvido por Desenvolvedor EE (DevEE), sem vínculo com a Prefeitura
Municipal de Macatuba.

A SDK não contém chaves privadas nem acessa rotas administrativas ou privadas:
ela só lê documentos públicos do Upptime (`central-macatuba/status` e
`central-macatuba/status-host`, via `raw.githubusercontent.com`) e do WebSocket
Monitor. URLs injetadas no Upptime por secret nunca são expostas pela SDK.

## Versões suportadas

| Versão | Suporte |
| --- | --- |
| Última versão publicada no npm | Sim |
| Versões anteriores | Não |

Enquanto a primeira versão estável não for publicada, correções de segurança
são feitas na branch de desenvolvimento e incluídas na publicação seguinte.

## Como relatar uma vulnerabilidade

Não abra uma issue pública para relatar uma vulnerabilidade.

Use um destes canais privados:

- [GitHub Security Advisories](https://github.com/central-macatuba/status-sdk/security/advisories/new)
  (relato privado de vulnerabilidade), ou
- e-mail para `centralmacatuba@centralmacatuba.qzz.io`, com o assunto
  começando por `[segurança] status-sdk`.

Inclua, se possível:

- descrição do problema e do impacto;
- versão da SDK e ambiente (Node.js, navegador, bundler, Workers);
- passos ou código mínimo para reproduzir;
- qualquer sugestão de correção.

Você receberá uma confirmação de recebimento assim que o relato for lido.
Pedimos que não divulgue publicamente os detalhes até que uma correção esteja
publicada ou até combinarmos uma data de divulgação.

## Escopo

Estão no escopo deste repositório, por exemplo:

- vazamento de URLs ou nomes de secrets do Upptime;
- aceitação de documentos malformados do monitor como se fossem válidos;
- comportamento inseguro de timeout, cancelamento ou tratamento de respostas;
- problemas na cadeia de publicação do pacote (workflows de release).

Vulnerabilidades nos serviços monitorados em si devem ser relatadas pelos
mesmos canais, indicando o serviço afetado, para serem encaminhadas ao
repositório correspondente.

## Emergências

O módulo SOS da Central Macatuba não é um serviço de atendimento ou despacho
de emergência e não recebe chamadas emergenciais. Em uma emergência, ligue
para **190** (Polícia Militar), **193** (Corpo de Bombeiros) ou **192** (SAMU).
