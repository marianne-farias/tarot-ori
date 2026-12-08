# Tarot Ori Roadmap

> Para o plano atualizado da campanha de lançamento 2027, consulte
> [PLANO-LANCAMENTO-CAMPANHA-2027.md](./PLANO-LANCAMENTO-CAMPANHA-2027.md). Este documento mantém a visão geral do produto.

## Prioridade atual

Lançar primeiro a versão web comercial. O `mobile-app` continua preservado, mas não bloqueia a
primeira publicação.

A fila executável, com status, dependências e critérios de saída, está em
`docs/WEB-LAUNCH-BACKLOG.md`.

## Entrega web

1. Backend real para autenticação por código, perfil, Primeira Escuta, catálogo e leituras.
2. Diário persistente com sincronização e controle de propriedade por usuário.
3. Carta do dia e oito tiragens do MVP com sorteio no servidor.
4. Ori+ preparado por entitlement, consentimento e cota, mesmo que a cobrança entre depois.
5. IA da Jornada em uma etapa posterior, com snapshots, validação e evidências.
6. Deploy, domínio, privacidade, exportação, exclusão de conta e observabilidade.

## Mobile depois

O `mobile-app` vai reutilizar `shared/` e a mesma API web quando o produto web estiver estável.
Isso evita manter regras diferentes de autenticação, sorteio, Diário e assinatura.

## Estimativa de referência

- MVP web autenticado: 3 a 5 semanas de trabalho focado.
- Web comercial com pagamentos, IA e preparação de lançamento: 5 a 8 semanas.
- Mobile conectado à mesma base: etapa posterior de 2 a 4 semanas.
