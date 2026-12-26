-- What a phone sent under an id of its own, so that sending it again never makes a second one. Nothing of what was in
-- it is here, only a fingerprint made with our own secret. What was made may be gone by now, and then it stays gone.
create table sent_once (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references person on delete cascade,
  send_id uuid not null,
  print text not null check (print ~ '^[0-9a-f]{64}$'),
  made_id uuid not null,
  made_at timestamptz not null default now(),
  unique (person_id, send_id)
);
create index on sent_once (made_at);
alter table sent_once enable row level security;
do $$
begin
  if not exists (select from pg_roles where rolname = 'anvaya_app') then return; end if;
  grant select, insert, update, delete on public.sent_once to anvaya_app;
  create policy the_app on public.sent_once to anvaya_app using (true) with check (true);
end $$;
