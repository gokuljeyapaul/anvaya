-- Rings open screens after what was changed is saved. A ring that didn't get through is tried again every minute.

-- When this person's screens were told to ask. Null until then. The live line itself never hears what has changed.
alter table change add column rung_at timestamptz;
-- It was tried, and nobody could be reached. Until it is made good, their screens ask often instead.
alter table change add column ring_failed boolean not null default false;
create index on change (person_id) where rung_at is null;

-- Lines that have to end, from the moment on until they have. It knows them only by names and fingerprints made with our
-- own secret. After an hour no line from before is left, and this goes too.
create table hang_up (
  id bigint generated always as identity primary key,
  name text not null,
  which jsonb not null,
  wanted_at timestamptz not null default now()
);
create index on hang_up (name);
alter table hang_up enable row level security;
do $$
begin
  if not exists (select from pg_roles where rolname = 'anvaya_app') then return; end if;
  grant select, insert, update, delete on public.hang_up to anvaya_app;
  grant usage, select on sequence public.hang_up_id_seq to anvaya_app;
  create policy the_app on public.hang_up to anvaya_app using (true) with check (true);
end $$;
