-- A file wherever it comes up, by its fingerprint.
alter table media add column print text;
create index on media (print);
create index on media (bytes) where print is null;

-- What was said of a file, once for each thing it was said about.
create table closed_file (
  path text not null,
  -- Null until somebody could read it.
  print text,
  -- That thing. No reference, because this outlives it.
  because_of uuid not null,
  -- `suspected` by one person, so that it is looked at strictly. `unclear` when that look didn't find it clearly fine, or
  -- had no answer yet. `fine` was said by an admin, about this thing.
  state text not null check (state in ('suspected', 'unclear', 'closed', 'fine')),
  -- Null for an order from the authorities, which doesn't say that there is a child in it.
  about text check (about = 'child_sexual'),
  -- By a look, and not only said by somebody. Then whoever shares it again is kept with it for the police.
  is_found boolean not null default false,
  by_id uuid references person on delete set null,
  -- Whose it was and where, when somebody said so. It stays closed for them, and there. They point at nobody.
  author_id uuid,
  circle_ids uuid[] not null default '{}',
  said_at timestamptz not null default clock_timestamp(),
  -- When whatever holds it has to be opened or closed. Null once that is done.
  due_at timestamptz default now(),
  primary key (path, because_of)
);
create index on closed_file (print);
create index on closed_file (due_at) where due_at is not null;
create index on closed_file (by_id);

-- Until now one report closed a file for good. Nobody knows any more which thing that was.
insert into closed_file (path, print, because_of, state, about)
  select print, print, md5(print)::uuid, 'suspected', 'child_sexual' from safety_look where version = 32767;
delete from safety_look where version = 32767;

alter table closed_file enable row level security;
-- The login of the running app, where there is one already.
do $$ begin
  if not exists (select from pg_roles where rolname = 'anvaya_app') then return; end if;
  grant select, insert, update, delete on public.closed_file to anvaya_app;
  create policy the_app on public.closed_file to anvaya_app using (true) with check (true);
end $$;
