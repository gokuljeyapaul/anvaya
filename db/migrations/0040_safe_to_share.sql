-- How each thing that others may see did when it was looked at. Others see it only while its status is `fine`, and
-- something without a row is closed. Never a word of what it says.
create table safety_check (
  id uuid primary key default gen_random_uuid(),
  post_id uuid unique references post on delete cascade,
  letter_id uuid unique references letter on delete cascade,
  memory_id uuid unique references memory on delete cascade,
  turn_id uuid unique references turn on delete cascade,
  -- Their name and picture.
  person_id uuid unique references person on delete cascade,
  -- Its name.
  circle_id uuid unique references circle on delete cascade,
  -- The names in it.
  invitation_id uuid unique references invitation on delete cascade,
  kind text not null generated always as (case
    when post_id is not null then 'post' when letter_id is not null then 'letter'
    when memory_id is not null then 'memory' when turn_id is not null then 'turn'
    when person_id is not null then 'person' when circle_id is not null then 'circle' else 'invitation' end) stored,
  thing_id uuid not null generated always as
    (coalesce(post_id, letter_id, memory_id, turn_id, person_id, circle_id, invitation_id)) stored,
  -- Whoever put it there, and so hears how it is doing.
  author_id uuid references person on delete set null,
  -- A fingerprint of what is in it, made with our secret. Another one means that it has to be looked at again.
  content text not null,
  -- `unsure` waits for a second look. `reported` was fine, until enough people said that it isn't.
  status text not null check (status in ('checking', 'waiting', 'unsure', 'held', 'reported', 'fine')),
  about text,
  help boolean not null default false,
  -- When others last stopped seeing it, or were to see it first.
  closed_since timestamptz not null default now(),
  next_try_at timestamptz not null default now(),
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  constraint safety_check_of_one_thing
    check (num_nonnulls(post_id, letter_id, memory_id, turn_id, person_id, circle_id, invitation_id) = 1)
);
create index on safety_check (author_id);
create index on safety_check (next_try_at) where status in ('checking', 'waiting');

-- What was seen in the same words or file before, so that nobody pays for them twice. Its key is a fingerprint too.
create table safety_look (
  print text primary key,
  -- Null while somebody is looking.
  verdict text check (verdict in ('fine', 'unsure', 'held')),
  about text,
  help boolean not null default false,
  -- How sure the look was, in tenths.
  sure smallint check (sure between 0 and 10),
  -- Which rules it was looked at by.
  version smallint not null,
  -- The work at the service that writes down what is said.
  listening text,
  began_at timestamptz not null default now()
);

-- What looking cost in a day, for everybody (nobody's id) and for each person. Apart from the money for stories.
create table safety_spending (
  day date not null,
  -- No reference, because a look that is still being paid for may outlive them.
  person_id uuid not null,
  paise integer not null check (paise >= 0),
  primary key (day, person_id)
);

create table report (
  id uuid primary key default gen_random_uuid(),
  check_id uuid not null references safety_check on delete cascade,
  by_id uuid references person on delete set null,
  category text not null,
  -- What it was when they reported it. A report says nothing about what came later.
  content text not null,
  reported_at timestamptz not null default now(),
  unique (check_id, by_id)
);
create index on report (by_id);

create table block (
  by_id uuid not null references person on delete cascade,
  person_id uuid not null references person on delete cascade check (person_id <> by_id),
  blocked_at timestamptz not null default now(),
  primary key (by_id, person_id)
);
create index on block (person_id);

-- What a core member took out of a circle. It can't be shared there again.
create table taken_out (
  check_id uuid not null references safety_check on delete cascade,
  circle_id uuid not null references circle on delete cascade,
  primary key (check_id, circle_id)
);
create index on taken_out (circle_id);

-- Anything sexual that may involve a child. The police may need it, so it outlives the thing, the circle and the
-- account, and points at none of them. Nothing in the app deletes a row, or a file that is named here.
create table child_case (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  thing_id uuid not null,
  author_id uuid,
  author_name text,
  words text,
  paths text[] not null,
  found_at timestamptz not null default now()
);
create index on child_case using gin (paths);

alter table safety_check enable row level security;
alter table safety_look enable row level security;
alter table safety_spending enable row level security;
alter table report enable row level security;
alter table block enable row level security;
alter table taken_out enable row level security;
alter table child_case enable row level security;

-- A new name or picture stays apart until it was looked at. Meanwhile others see the one before, or "?".
alter table person
  -- When they agreed that what they share is checked first.
  add column agreed_at timestamptz,
  add column wanted_name text check (wanted_name <> ''),
  add column wanted_picture_id uuid references media;
create index on person (wanted_picture_id);
alter table circle add column wanted_name text check (wanted_name <> '');

-- What families shared before stays where it is. Nobody has looked at it, which its empty fingerprint says.
insert into safety_check (post_id, author_id, content, status) select id, author_id, '', 'fine' from post;
insert into safety_check (letter_id, author_id, content, status) select id, from_id, '', 'fine' from letter;
insert into safety_check (memory_id, author_id, content, status) select id, owner_id, '', 'fine' from memory;
insert into safety_check (turn_id, author_id, content, status) select id, author_id, '', 'fine' from turn;
insert into safety_check (invitation_id, author_id, content, status) select id, invited_by, '', 'fine' from invitation;

-- The login of the running app, where there is one already.
do $$ declare ours text; begin
  if not exists (select from pg_roles where rolname = 'anvaya_app') then return; end if;
  foreach ours in array array['safety_check', 'safety_look', 'safety_spending', 'report', 'block', 'taken_out',
                              'child_case'] loop
    execute format('grant select, insert, update, delete on public.%I to anvaya_app', ours);
    if not exists (select from pg_policies where schemaname = 'public' and tablename = ours and policyname = 'the_app')
      then execute format('create policy the_app on public.%I to anvaya_app using (true) with check (true)', ours);
    end if;
  end loop;
end $$;
