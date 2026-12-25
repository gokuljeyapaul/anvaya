-- Which day somebody last opened it, and never who. Nobody wrote that down before, so older circles start today.
alter table circle add column opened_on date not null default (now() at time zone 'utc')::date;

-- Since when a job is done or has failed for good. The same for older ones.
alter table job add column finished_at timestamptz;
update job set finished_at = now() where status in ('done', 'failed');

-- What each clean-up removed: what kind, how many, how big and when. Nothing else belongs here.
create table clean_up (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind <> ''),
  count integer not null check (count >= 0),
  bytes bigint not null check (bytes >= 0),
  made_at timestamptz not null default now()
);
alter table clean_up enable row level security;

-- Someone who closed their account leaves a row without a name, for as long as another person's story needs it.
alter table person alter column name drop not null;
alter table person add constraint person_with_a_login_has_a_name check (name is not null or login_id is null);

-- Closing an account takes the login away at the sign-in service too, which may need more than one try.
alter table event drop constraint event_kind_check;
alter table event add constraint event_kind_check check (kind in ('media_arrived', 'account_closed'));
