# Tarot Ori Backend

Foundation for the commercial API described in `Tarot-Ori-Especificacao-Backend.docx`.

Supabase is the selected provider for the first web launch. The folder intentionally has no
provider SDK wired into request handlers yet; the migration and contracts are prepared first so
the server boundary is explicit before credentials are introduced.

## Current scope

- Passwordless authentication by one-time email code.
- User/profile ownership boundaries.
- Versioned editorial catalog and spread positions.
- Server-owned reading sessions and per-position reveals.
- Daily-card uniqueness by user and civil day.
- Diary, consent, entitlement and subscription records.
- Journey reports, daily question quota, idempotency and worker jobs.

## Important rules

- The browser never chooses the card or orientation.
- A client flag never grants Ori+ access or AI quota.
- Reading order and orientation are stored server-side and are immutable after session creation.
- Conversation with Ori reveals one position at a time and never returns the full sequence.
- AI input is a server-built snapshot of eligible sources, never raw client instructions.
- Personal text must not enter operational logs or analytics payloads.
- The first Journey prompt contract is provider-neutral in `src/journey-prompt.js`: it applies consent scope, computes deterministic evidence and requires source-backed structured output.
- `src/openai-journey.js` is the server-only OpenAI Responses adapter. Keep `OPENAI_API_KEY` out of browser, mobile and repository code.
- `src/journey-worker.js` processes an admitted question through the prompt contract and persists either a completed answer or `needs_context`.
- `src/worker.mjs` claims pending Supabase jobs and runs the OpenAI worker. Use `npm run worker:once` for a single test cycle or `npm run worker` for polling.
- The same worker prioritizes `account_delete` jobs and removes the Supabase Auth user with the server-only service-role credential. The account deletion migration must be applied before exposing the button in production.

## Asaas billing service

New checkouts remain closed unless `BILLING_SALES_ENABLED=true` and the date is at
least 01/01/2027 00:00 America/Sao_Paulo. Keep the flag false during commercial
validation and the transition from Sandbox to production. The plans endpoint reports
`salesOpen` and returns no offers while closed. Cancellation and authenticated
webhooks remain available independently of the sales flag. The implementation and
cutover plan is tracked in `../docs/PLANO-COMERCIAL-ASAAS-2027.md`.

`src/server.mjs` is a separate Railway service from the worker. It exposes:

- `GET /v1/billing/plans` for the published Ori+ plan values.
- `GET /v1/billing/catalog` for the versioned catalog, sales state and approved prices.
- `POST /v1/billing/checkout` to create a server-side Asaas Checkout after validating the Supabase session.
- `POST /webhooks/asaas` to receive authenticated, idempotent Asaas events.

Keep `ASAAS_API_KEY`, `ASAAS_WEBHOOK_AUTH_TOKEN` and `SUPABASE_SERVICE_ROLE_KEY` only in the
Railway backend service. The browser receives only the public billing service URL and the hosted
Checkout link. Apply `202612100006_asaas_billing.sql` before starting this service.

Approved prices live in `src/billing-catalog.js`; the old `ORI_PLUS_MONTHLY_CENTS`
and `ORI_PLUS_ANNUAL_CENTS` overrides no longer determine new checkout quotes. The
browser reads the catalog and submits the chosen plan and price version, never the
amount to charge. A changed price returns HTTP 409 before provider work. Versioned
renewal terms and new admission rules still need their later phases before sales
are enabled. Environment isolation is prepared locally in
`202612300002_billing_environment_isolation.sql`; do not apply it to production yet.

`ASAAS_ENVIRONMENT` must explicitly be `sandbox` or `production`, paired with the
matching `ASAAS_API_URL`. There is no implicit production endpoint. Orders and
provider references carry the environment; cancellation cannot select a contract
from another environment. Checkout redirects must use the corresponding Asaas host.

Webhook ingestion now uses the service-only `record_asaas_event` RPC. It records
events idempotently per environment, matches unambiguous references and quarantines
conflicting/mixed-environment references. It does not grant or renew access yet:
commercial processing remains phase 3. Events stay pending with their original
payloads for that processing. The old unscoped RPC is retired by the migration.
Never enable sales from this intermediate branch state.

Existing test/unknown financial grants remain stored but cannot authorize official
access, including through security-definer Journey admission. Manual lifetime grants
are preserved. A service-only inventory and read-only review queries are available
in `supabase/diagnostics/billing_environment_inventory.sql` after migration.

Database checks use only a dedicated PostgreSQL container with no network:
`docker run --detach --rm --name ori-billing-isolation-test --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine`,
then `node backend/tests/run-billing-isolation.mjs` from the repository root after
PostgreSQL is ready, and `docker stop ori-billing-isolation-test` afterwards. The
test runner checks the exact container/image/network and loads no Supabase secrets.

Local read-only commercial preview: run `npm.cmd run preview:commercial` from
`ori-app` and open `http://127.0.0.1:4180/`. It uses the same catalog and offer renderer,
simulates January, regular prices, closed sales and a catalog outage, and exposes no
payment or database operations. The server binds only to loopback.

For Railway, create a second service from this repository with root directory `backend` and start
command `npm run server`. The existing worker remains a separate service with `npm run worker`.

## Next implementation step

Implement the `/v1` handlers against Supabase with transactional repositories. The next vertical
slice should admit a daily Journey question with idempotency, consent validation, quota reservation
and a worker that calls the provider using `src/journey-prompt.js`. The repository adapter and
job polling loop are now wired through `src/supabase-worker.js`; the next slice is the authenticated
frontend flow to submit a question and poll its result.
# E-mails financeiros e atendimento de reembolso

Na branch comercial, a migration `202612310005_customer_billing_emails.sql` prepara
uma fila transacional de pagamento confirmado, renovação cancelada, recebimento do
pedido de reembolso e estorno confirmado. Sem disparo retroativo ao aplicar a migration.

No serviço billing, configurar antes de habilitar a entrega:

```dotenv
RESEND_API_KEY=chave-com-permissao-no-dominio-do-remetente
RESEND_FROM_EMAIL=Tarot Ori <noreply@email.tarotori.com.br>
BILLING_REFUND_ALERTS_ENABLED=true
BILLING_CUSTOMER_EMAILS_ENABLED=true
```

O remetente deve estar verificado no Resend. O aviso interno vai exclusivamente
para `contato@trincastudio.com.br`, com o e-mail do cliente no corpo e Reply-To.
Os avisos ao cliente usam seu e-mail cadastrado; não aceitam destinatário enviado
pelo navegador. No Sandbox, destinatários fictícios `.test` não são enviados.

As filas retomam tentativas no ciclo de um minuto do billing. Cada entrega possui
chave de idempotência no Resend e estado persistido. Verificar falhas em
`customer_billing_emails.last_error_code` e
`billing_refund_requests.notification_error`. Atendimento/revisão exige acompanhamento
pela Trinca; não negar automaticamente direitos por leitura consumida.

Preparado e testado somente localmente até autorização para publicação.

## Virada comercial de 2027

Seguir `../docs/VIRADA-APP-2027.md`. Em produção, novas compras exigem
`PUBLIC_SITE_MODE=app` (referência à variável do serviço web no Railway), além
das flags de vendas e da data de lançamento. Preparar banco, credenciais e
webhook antes da troca. Fechar vendas não interrompe cancelamentos, reembolsos
ou processamento de eventos de pagamentos existentes.
