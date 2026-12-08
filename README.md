# Tarot Ori

Monorepo do Tarot Ori com duas entregas em paralelo:

- `ori-app/`: web app local/estático.
- `mobile-app/`: app mobile Android/iOS com Expo.
- `shared/`: espaço para código, dados e decisões reaproveitáveis entre web e mobile.
- `backend/`: fundação da API comercial e migrações PostgreSQL.
- `docs/ROADMAP.md`: prioridade web-first e ordem das próximas entregas.
- `docs/WEB-LAUNCH-BACKLOG.md`: fila executável do lançamento web, com dependências e critérios de saída.

## Rodar o web app

```sh
cd ori-app
node server.mjs
```

Depois abra:

```text
http://127.0.0.1:4173
```

## Rodar o app mobile

```sh
cd mobile-app
npm.cmd install
npm.cmd run start
```

No Windows, use `npm.cmd` se o PowerShell bloquear `npm.ps1`.

## Direção do projeto

O web app continua funcionando como referência e produto web. O mobile app será construído em paralelo, reaproveitando imagens, textos, catálogo e regras sempre que fizer sentido.

## Diretrizes comerciais

As novas regras do produto estão refletidas em `backend/README.md`, `backend/db/migrations/001_initial_schema.sql`
e `shared/contracts.js`. A primeira base comercial considera login sem senha por código de e-mail,
leituras sorteadas no servidor, Diário persistente, Ori+ protegido por entitlement e processamento de IA
com consentimento, snapshots e validação de evidências.

Supabase foi escolhido como provedor do lançamento web. O banco, autenticação e RLS ficam
preparados em `supabase/`; e-mail, IA e pagamentos ainda precisam ser configurados.

O lançamento será web-first. O `mobile-app` fica como segunda etapa e consumirá a mesma API e o
mesmo núcleo em `shared/`.
