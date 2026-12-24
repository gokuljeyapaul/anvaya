-- Up to when each person has listened to a thread. Anything later is news on Home.
create table heard (
  thread_id uuid not null references thread on delete cascade,
  person_id uuid not null references person on delete cascade,
  heard_at timestamptz not null default now(),
  primary key (thread_id, person_id)
);
alter table heard enable row level security;
