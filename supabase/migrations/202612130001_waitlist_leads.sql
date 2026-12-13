create table if not exists public.waitlist_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null unique check (char_length(email) between 3 and 254),
  phone text not null check (phone ~ '^[0-9]{10,13}$'),
  source text not null default 'landing_page',
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.waitlist_leads enable row level security;

comment on table public.waitlist_leads is 'Leads capturados na página pública de pré-lançamento do Tarot Ori.';

-- A captura é gravada pelo servidor usando a service role. Não há leitura pública
-- nem inserção direta pelo navegador anon.
