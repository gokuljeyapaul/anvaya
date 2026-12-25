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
  -- Whoever put it there, and so hears how it is doing. No reference, or a look and somebody who closes their account
  -- could wait for each other for ever.
  author_id uuid,
  -- A fingerprint of what is in it, made with our secret. Another one means that it has to be looked at again.
  content text not null,
  -- `too_long` costs more to check than one person may use in a day, and is tried again every day. `unsure` waits for a
  -- second look. `reported` was fine, until people said that it isn't. `for_admin` was reported as
  -- sexual with a child, and only an admin gets it out of there.
  status text not null check (status in ('checking', 'waiting', 'too_long', 'unsure', 'held', 'reported', 'for_admin', 'fine')),
  about text,
  help boolean not null default false,
  -- When others last stopped seeing it, or were to see it first.
  closed_since timestamptz not null default now(),
  next_try_at timestamptz not null default now(),
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  -- Since when somebody could have looked. One that doesn't end within a day ends as one that nobody could do.
  began_at timestamptz not null default now(),
  -- When others could see it for the first time. A letter that came has come, whatever is said about it later.
  opened_at timestamptz,
  -- All that is in it, only while it waits for a look.
  pending jsonb,
  constraint safety_check_of_one_thing
    check (num_nonnulls(post_id, letter_id, memory_id, turn_id, person_id, circle_id, invitation_id) = 1)
);
create index on safety_check (author_id);
create index on safety_check (next_try_at) where status in ('checking', 'waiting', 'too_long');

-- What was deleted or changed before anybody had looked at it. It goes after that look, and its files with it, unless
-- they have to be kept.
create table safety_left (
  id uuid primary key default gen_random_uuid(),
  thing jsonb not null,
  author_id uuid,
  author_name text,
  paths text[] not null,
  left_at timestamptz not null default now(),
  next_try_at timestamptz not null default now()
);
create index on safety_left (next_try_at);

-- However it goes: by hand, with a circle or with an account.
create function keep_until_looked() returns trigger language plpgsql as $$ begin
  if tg_op = 'UPDATE' then
    if new.content = old.content then return null; end if;
  end if;
  insert into safety_left (thing, author_id, author_name, paths)
    values (old.pending, old.author_id, (select coalesce(wanted_name, name) from person where id = old.author_id),
      array(select unnest(array[file->>'path', file->>'uploadPath']) from jsonb_array_elements(old.pending->'files') file));
  return null;
end $$;
create trigger safety_check_leaves after update or delete on safety_check
  for each row when (old.pending is not null) execute function keep_until_looked();

-- What was seen in the same words or file before, so that nobody pays for them twice. Its key is a fingerprint too.
create table safety_look (
  print text primary key,
  -- Null while somebody is looking.
  verdict text check (verdict in ('fine', 'unsure', 'held')),
  about text,
  help boolean not null default false,
  -- How sure the look was, in tenths.
  sure smallint check (sure between 0 and 10),
  -- How likely it is intimate, in hundredths. Words that somebody reported as that open again only below 3.
  intimate smallint check (intimate between 0 and 100),
  -- Which rules it was looked at by. The highest there is, when people said it: no later rule finds that fine.
  version smallint not null,
  -- The work at the service that writes down what is said.
  listening text,
  -- When that was paid, as a day in India, and what was set aside for it.
  paid_on date,
  paid integer,
  -- What was said, only until the look at it has ended, so that nobody pays for it twice.
  heard text,
  heard_at timestamptz,
  began_at timestamptz not null default now()
);
create index on safety_look (heard_at) where heard is not null;

-- What looking cost in a day, for everybody (nobody's id) and for each person. Apart from the money for stories.
create table safety_spending (
  day date not null,
  -- No reference, because a look that is still being paid for may outlive them, and because all who answer through the
  -- links of one person pay as somebody of their own.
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
  -- The files in it. They are still the same when only the words beside them change.
  paths text[] not null default '{}',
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
alter table safety_left enable row level security;
alter table safety_look enable row level security;
alter table safety_spending enable row level security;
alter table report enable row level security;
alter table block enable row level security;
alter table taken_out enable row level security;
alter table child_case enable row level security;

-- A new name, city or picture stays apart until it was looked at. Meanwhile others see the one before, or "?".
alter table person
  -- When they agreed that what they share is checked first.
  add column agreed_at timestamptz,
  add column wanted_name text check (wanted_name <> ''),
  add column wanted_picture_id uuid references media,
  -- Its name and country.
  add column wanted_city jsonb;
create index on person (wanted_picture_id);
alter table circle add column wanted_name text check (wanted_name <> '');

-- What families shared before stays where it is. Nobody has looked at it, which its empty fingerprint says.
insert into safety_check (post_id, author_id, content, status, opened_at) select id, author_id, '', 'fine', now() from post;
insert into safety_check (letter_id, author_id, content, status, opened_at) select id, from_id, '', 'fine', now() from letter;
insert into safety_check (memory_id, author_id, content, status, opened_at) select id, owner_id, '', 'fine', now() from memory;
insert into safety_check (turn_id, author_id, content, status, opened_at) select id, author_id, '', 'fine', now() from turn;
insert into safety_check (invitation_id, author_id, content, status, opened_at) select id, invited_by, '', 'fine', now() from invitation;

-- The login of the running app, where there is one already.
do $$ declare ours text; begin
  if not exists (select from pg_roles where rolname = 'anvaya_app') then return; end if;
  foreach ours in array array['safety_check', 'safety_left', 'safety_look', 'safety_spending', 'report', 'block', 'taken_out',
                              'child_case'] loop
    execute format('grant select, insert, update, delete on public.%I to anvaya_app', ours);
    if not exists (select from pg_policies where schemaname = 'public' and tablename = ours and policyname = 'the_app')
      then execute format('create policy the_app on public.%I to anvaya_app using (true) with check (true)', ours);
    end if;
  end loop;
end $$;
