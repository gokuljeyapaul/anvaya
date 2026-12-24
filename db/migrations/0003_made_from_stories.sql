create table kept_word (
  id uuid primary key default gen_random_uuid(),
  turn_id uuid not null references turn on delete cascade,
  word integer not null check (word >= 0),
  kept_by uuid not null references person,
  created_at timestamptz not null default now(),
  unique (turn_id, word)
);

create table consent (
  person_id uuid not null references person on delete cascade,
  kind text not null check (kind in ('ai_processing', 'voice_cloning')),
  granted boolean not null,
  changed_at timestamptz not null default now(),
  primary key (person_id, kind)
);

create table job (
  id uuid primary key default gen_random_uuid(),
  turn_id uuid not null references turn on delete cascade,
  kind text not null check (kind in ('transcribe', 'translate', 'suggest', 'direct', 'read_aloud')),
  status text not null default 'waiting' check (status in ('waiting', 'running', 'done', 'failed', 'daily_limit')),
  external_id text unique,
  attempts integer not null default 0 check (attempts >= 0),
  cost_paise integer not null default 0 check (cost_paise >= 0),
  created_at timestamptz not null default now(),
  unique (turn_id, kind)
);
create index on job (created_at);

-- Everything AI made. Safe to delete and make again.
create table derived (
  id uuid primary key default gen_random_uuid(),
  turn_id uuid not null references turn on delete cascade,
  kind text not null check (kind in ('transcript', 'translation', 'suggestions', 'scenes', 'read_aloud')),
  content jsonb not null,
  created_at timestamptz not null default now(),
  unique (turn_id, kind)
);

alter table kept_word enable row level security;
alter table consent enable row level security;
alter table job enable row level security;
alter table derived enable row level security;
