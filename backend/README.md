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

`src/server.mjs` is a separate Railway service from the worker. It exposes:

- `GET /v1/billing/plans` for the published Ori+ plan values.
- `POST /v1/billing/checkout` to create a server-side Asaas Checkout after validating the Supabase session.
- `POST /webhooks/asaas` to receive authenticated, idempotent Asaas events.

Keep `ASAAS_API_KEY`, `ASAAS_WEBHOOK_AUTH_TOKEN` and `SUPABASE_SERVICE_ROLE_KEY` only in the
Railway backend service. The browser receives only the public billing service URL and the hosted
Checkout link. Apply `202612100006_asaas_billing.sql` before starting this service.

For Railway, create a second service from this repository with root directory `backend` and start
command `npm run server`. The existing worker remains a separate service with `npm run worker`.

## Next implementation step

Implement the `/v1` handlers against Supabase with transactional repositories. The next vertical
slice should admit a daily Journey question with idempotency, consent validation, quota reservation
and a worker that calls the provider using `src/journey-prompt.js`. The repository adapter and
job polling loop are now wired through `src/supabase-worker.js`; the next slice is the authenticated
frontend flow to submit a question and poll its result.
