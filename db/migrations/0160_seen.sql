-- What somebody has opened, so that it isn't new to them any more. Nobody else is ever told.
create table seen (
  person_id uuid not null references person on delete cascade,
  post_id uuid references post on delete cascade,
  letter_id uuid references letter on delete cascade,
  memory_id uuid references memory on delete cascade,
  check (num_nonnulls(post_id, letter_id, memory_id) = 1),
  unique (post_id, person_id),
  unique (letter_id, person_id),
  unique (memory_id, person_id)
);
create index on seen (person_id);
alter table seen enable row level security;

-- When they came into the circle, or came back. Nothing from before is new to them. For everybody who is there already
-- it is now, or all that was ever shared would be new.
alter table circle_member add column came_at timestamptz not null default now();

do $$
begin
  if not exists (select from pg_roles where rolname = 'anvaya_app') then return; end if;
  grant select, insert, update, delete on public.seen to anvaya_app;
  create policy the_app on public.seen to anvaya_app using (true) with check (true);
end $$;
