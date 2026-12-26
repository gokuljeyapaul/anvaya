-- What an open screen has to take away, or can look for. Kept for a day: a screen that was away longer starts anew.

-- One row for each person whose view changed, saved with whatever changed it. Neither this nor `file_link` holds on to
-- the person: whoever closes a post or a letter would wait for somebody closing their account, who waits for the letter.
create table change (
  id bigint generated always as identity primary key,
  person_id uuid not null,
  -- `gone` names one thing they could see before. `everything` is for a change too big to list. `new` names nothing.
  what text not null check (what in ('gone', 'everything', 'new')),
  kind text,
  thing_id uuid,
  -- Transactions end in another order than they begin. By this, somebody who asks never misses one that ended late.
  made_by xid8 not null default pg_current_xact_id(),
  created_at timestamptz not null default now(),
  check ((what = 'gone') = (kind is not null and thing_id is not null)),
  check ((kind is null) = (thing_id is null))
);
create index on change (person_id, made_by);
create index on change (created_at);

-- Who holds a link to which file that still works. Only so that it can be ended before its time.
create table file_link (
  path text not null,
  person_id uuid not null,
  until timestamptz not null,
  primary key (path, person_id)
);
create index on file_link (person_id);
create index on file_link (until);

-- Where a file lies now. Every other table goes on calling it by its first path, so a recording is still never changed.
-- A file that isn't here was never moved.
create table file_place (
  path text primary key,
  place text not null unique,
  -- Somebody who may not open it any more still holds a link to it, so it has to go somewhere else.
  move_wanted_at timestamptz,
  -- Where it was before. A link to any of these works until the file there is removed.
  left_behind text[] not null default '{}'
);
create index on file_place (move_wanted_at) where move_wanted_at is not null;

alter table change enable row level security;
alter table file_link enable row level security;
alter table file_place enable row level security;

-- The login of the running app, where there is one already.
do $$ declare ours text; begin
  if not exists (select from pg_roles where rolname = 'anvaya_app') then return; end if;
  foreach ours in array array['change', 'file_link', 'file_place'] loop
    execute format('grant select, insert, update, delete on public.%I to anvaya_app', ours);
    if not exists (select from pg_policies where schemaname = 'public' and tablename = ours and policyname = 'the_app')
      then execute format('create policy the_app on public.%I to anvaya_app using (true) with check (true)', ours);
    end if;
  end loop;
  grant usage, select on sequence public.change_id_seq to anvaya_app;
end $$;
