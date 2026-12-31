// Run only against the dedicated no-network disposable container. No Supabase
// configuration, credentials, project link or remote database URL is loaded.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const container = 'ori-billing-isolation-test';
const inspect = spawnSync('docker', ['inspect', '--format', '{{.HostConfig.NetworkMode}} {{.Config.Image}}', container], { encoding: 'utf8' });
if (inspect.status !== 0 || inspect.stdout.trim() !== 'none postgres:16-alpine') {
  process.stderr.write('Refusing database test: expected isolated postgres:16-alpine container with no network.\n');
  process.exit(1);
}
const files = [
  './billing-environment.bootstrap.sql',
  '../../supabase/migrations/202611170001_initial_schema.sql',
  '../../supabase/migrations/202612100006_asaas_billing.sql',
  '../../supabase/migrations/202612110002_asaas_subscription_link.sql',
  '../../supabase/migrations/202612070001_campaign_mode.sql',
  '../../supabase/migrations/202612070002_campaign_participants.sql',
  '../../supabase/migrations/202612170006_fix_journey_local_day_ambiguity.sql',
  '../../supabase/migrations/202612190004_campaign_daily_reading_gate.sql',
  './billing-environment.before.sql',
  '../../supabase/migrations/202612300002_billing_environment_isolation.sql',
  './billing-environment.after.sql'
];
const migration = readFileSync(new URL('../../supabase/migrations/202612300002_billing_environment_isolation.sql', import.meta.url), 'utf8');
const sql = files.map(file => readFileSync(new URL(file, import.meta.url), 'utf8')).join('\n\n') + `
create temporary table repeat_counts as
  select 'orders' as kind, count(*) as total from public.billing_orders
  union all select 'events', count(*) from public.payment_events
  union all select 'subscriptions', count(*) from public.subscriptions
  union all select 'grants', count(*) from public.entitlements;
${migration}
do $repeat$
begin
  if exists (select * from repeat_counts except
    (select 'orders', count(*) from public.billing_orders
    union all select 'events', count(*) from public.payment_events
    union all select 'subscriptions', count(*) from public.subscriptions
    union all select 'grants', count(*) from public.entitlements)) then
    raise exception 'Reapplying the migration changed stored financial record counts';
  end if;
  if exists (select 1 from original_grants g where not exists
    (select 1 from public.entitlements e where to_jsonb(e)-'billing_environment'=g.snapshot)) then
    raise exception 'Reapplying the migration changed legacy/manual grant content';
  end if;
end;
$repeat$;
select 'billing migration repeat: all checks passed' as result;
`;
const result = spawnSync('docker', ['exec', '-i', container, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-U', 'postgres'], {
  encoding: 'utf8', input: sql, maxBuffer: 4 * 1024 * 1024
});
if (result.status !== 0) process.stderr.write(result.stderr || String(result.error));
else process.stdout.write(result.stdout);
process.exit(result.status || (result.error ? 1 : 0));
