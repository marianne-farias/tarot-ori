create extension if not exists pgcrypto;

create table app_users (
  id uuid primary key default gen_random_uuid(),
  auth_subject text not null unique,
  email text not null unique,
  email_verified_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table profiles (
  user_id uuid primary key references app_users(id) on delete cascade,
  display_name text,
  auto_save_readings boolean not null default false,
  reduced_motion boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (display_name is null or char_length(display_name) <= 50)
);

create table auth_challenges (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  code_hash text not null,
  request_key text not null,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  max_attempts integer not null default 5 check (max_attempts > 0),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (email, request_key)
);

create table first_listening (
  user_id uuid primary key references app_users(id) on delete cascade,
  status text not null default 'not_started' check (status in ('not_started', 'skipped', 'completed')),
  questionnaire_version integer not null default 1,
  answers jsonb not null default '{}'::jsonb,
  intention text,
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table catalog_versions (
  id uuid primary key default gen_random_uuid(),
  version text not null unique,
  status text not null check (status in ('draft', 'review', 'published', 'retired')),
  created_at timestamptz not null default now(),
  published_at timestamptz
);

create table cards (
  catalog_version_id uuid not null references catalog_versions(id),
  card_id text not null,
  number integer not null,
  official_name text not null,
  cycle text not null,
  editorial_title text,
  keywords jsonb not null default '[]'::jsonb,
  force_text text,
  reversed_text text,
  cultural_attributes jsonb not null default '{}'::jsonb,
  art_path text,
  editorial_status text not null default 'draft' check (editorial_status in ('draft', 'review', 'approved', 'retired')),
  primary key (catalog_version_id, card_id),
  unique (catalog_version_id, number)
);

create table spreads (
  catalog_version_id uuid not null references catalog_versions(id),
  spread_id text not null,
  name text not null,
  purpose text not null,
  occasion text not null,
  offer text not null,
  example_question text not null,
  practice text not null,
  count integer not null check (count > 0),
  sequential boolean not null default false,
  primary key (catalog_version_id, spread_id)
);

create table spread_positions (
  catalog_version_id uuid not null,
  spread_id text not null,
  position_number integer not null check (position_number > 0),
  position_key text not null,
  label text not null,
  primary key (catalog_version_id, spread_id, position_number),
  foreign key (catalog_version_id, spread_id) references spreads(catalog_version_id, spread_id) on delete cascade,
  unique (catalog_version_id, spread_id, position_key)
);

create table reading_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_users(id) on delete cascade,
  catalog_version_id uuid not null references catalog_versions(id),
  spread_id text not null,
  status text not null default 'created' check (status in ('created', 'in_progress', 'completed', 'abandoned')),
  intention text,
  local_day date,
  timezone text not null default 'America/Sao_Paulo',
  is_saved boolean not null default false,
  version integer not null default 1,
  draw_state jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (user_id, id),
  foreign key (catalog_version_id, spread_id) references spreads(catalog_version_id, spread_id)
);

create unique index one_daily_reading_per_user_day
  on reading_sessions (user_id, local_day)
  where spread_id = 'daily' and local_day is not null;

create table reading_positions (
  reading_id uuid not null references reading_sessions(id) on delete cascade,
  position_number integer not null check (position_number > 0),
  card_id text not null,
  orientation text not null check (orientation in ('upright', 'reversed')),
  revealed_at timestamptz,
  reflection text,
  primary key (reading_id, position_number)
);

create table diary_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_users(id) on delete cascade,
  type text not null check (type in ('reflection', 'dream', 'intuition', 'reading_note', 'journey_answer')),
  title text not null,
  body text not null,
  occurred_at timestamptz not null,
  source_reading_id uuid references reading_sessions(id) on delete set null,
  source_question_id uuid,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (char_length(title) <= 120),
  check (char_length(body) <= 20000)
);

create index diary_entries_feed on diary_entries (user_id, occurred_at desc, id desc);

create table consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_users(id) on delete cascade,
  purpose text not null check (purpose in ('journey_ai', 'analytics', 'communications')),
  policy_version text not null,
  granted_at timestamptz,
  revoked_at timestamptz,
  unique (user_id, purpose, policy_version)
);

create table entitlements (
  user_id uuid not null references app_users(id) on delete cascade,
  feature text not null,
  status text not null check (status in ('active', 'trialing', 'canceled', 'expired', 'unpaid')),
  paid_through_at timestamptz,
  source text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, feature)
);

create table subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_users(id) on delete cascade,
  provider text not null,
  provider_subscription_id text not null unique,
  status text not null,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text not null,
  payload jsonb not null,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);

create table journey_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_users(id) on delete cascade,
  report_type text not null check (report_type in ('weekly', 'deep')),
  status text not null check (status in ('pending', 'processing', 'completed', 'insufficient_data', 'failed', 'invalidated')),
  window_start timestamptz not null,
  window_end timestamptz not null,
  scope_version text not null,
  source_revision text not null,
  output jsonb,
  model_version text,
  prompt_version text,
  input_versions jsonb,
  token_usage integer,
  latency_ms integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, report_type, window_start, window_end, scope_version, source_revision)
);

create table journey_report_sources (
  report_id uuid not null references journey_reports(id) on delete cascade,
  source_type text not null,
  source_id uuid not null,
  source_version integer not null,
  primary key (report_id, source_type, source_id)
);

create table journey_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app_users(id) on delete cascade,
  status text not null check (status in ('pending', 'processing', 'completed', 'needs_context', 'failed', 'invalidated')),
  prompt text not null,
  answer jsonb,
  consent_version text not null,
  local_day date not null,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (user_id, idempotency_key)
);

create table journey_question_sources (
  question_id uuid not null references journey_questions(id) on delete cascade,
  source_type text not null,
  source_id uuid not null,
  source_version integer not null,
  primary key (question_id, source_type, source_id)
);

create table journey_quota_reservations (
  user_id uuid not null references app_users(id) on delete cascade,
  local_day date not null,
  question_id uuid not null references journey_questions(id) on delete cascade,
  status text not null check (status in ('reserved', 'consumed', 'released')),
  lease_expires_at timestamptz not null,
  execution_token text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, local_day),
  unique (question_id)
);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  job_type text not null check (job_type in ('journey_report', 'journey_question', 'account_export', 'account_delete')),
  subject_id uuid not null,
  status text not null check (status in ('pending', 'processing', 'completed', 'failed', 'canceled')),
  attempt_count integer not null default 0,
  dedupe_key text not null unique,
  snapshot jsonb,
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);

create table idempotency_keys (
  user_id uuid not null references app_users(id) on delete cascade,
  route text not null,
  key text not null,
  request_hash text not null,
  response_status integer,
  response_body jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, route, key)
);
