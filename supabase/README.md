# Supabase

Supabase is now the selected backend provider for the web launch.

## Project setup

1. Create a Supabase project in the chosen region.
2. Open the SQL Editor and run `migrations/202611170001_initial_schema.sql`.
3. Run `migrations/202611170002_catalog_seed.sql` to publish the initial symbolic catalog and eight MVP spreads.
4. Run `migrations/202611170003_reading_rpc.sql` to enable server-side reading sessions and secure reveals.
5. Run `migrations/202611170004_save_reading.sql` to enable saving completed readings remotely.
6. Run `migrations/202611260001_editorial_catalog.sql` to publish the approved 78-card editorial catalog from the two Tarot Ori notebooks.
7. Run `migrations/202611260002_inverted_draws.sql` to enable the 20% reversed-card rule in server-side draws.
8. Run `migrations/202611260003_journey_ai_consent.sql` to enable explicit AI consent and source scope.
9. Run `migrations/202611260004_journey_question_admission.sql` to enable daily Journey question admission, idempotency and quota reservation.
10. Run `migrations/202612100001_phase0_rls_hardening.sql` to restore read access for the user's saved readings and make Journey question answers server-owned.
11. Run `migrations/202612100002_account_deletion.sql` to enable immediate account deletion through the worker.
12. Run `migrations/202612100003_account_export.sql` to enable authenticated export of account data.
13. Enable email OTP in Authentication settings.
14. Configure the email sender and redirect URL for the web app.
15. Keep the project URL and publishable key in the web deployment environment.
16. Keep the service-role key only in the server environment. Never put the service-role key in browser code.

## Environment values

The frontend will eventually use:

```text
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

The backend will additionally use:

```text
SUPABASE_SERVICE_ROLE_KEY=server-only-secret
```

Do not commit real values. The server-side key bypasses Row Level Security and must never be
sent to the browser or mobile bundle.

## Current migration boundary

The migration creates the database contract and Row Level Security policies. The account deletion
request is queued in `jobs`; the Railway worker must be deployed and running with the Supabase
service-role key for the Auth user and its cascading application data to be removed.
