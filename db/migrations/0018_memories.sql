-- Things people gather under one title. Only its owner sees it until they share it.
create table memory (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references person,
  title text not null check (title <> ''),
  text text check (text <> ''),
  -- When it happened, as exactly as anyone knows: a year, a month or a day.
  happened_year integer check (happened_year between 1 and 9999),
  happened_month integer check (happened_month between 1 and 12),
  happened_day integer check (happened_day between 1 and 31),
  created_at timestamptz not null default now(),
  constraint memory_month_has_a_year check (happened_month is null or happened_year is not null),
  constraint memory_day_has_a_month check (happened_day is null or happened_month is not null)
);
create index on memory (owner_id);

-- Which circles see it, and since when.
create table memory_circle (
  memory_id uuid not null references memory on delete cascade,
  circle_id uuid not null references circle on delete cascade,
  shared_at timestamptz not null default now(),
  primary key (memory_id, circle_id)
);
create index on memory_circle (circle_id);

-- What is in it. This gives nobody access: whoever looks sees only what they could open by itself. Whatever is deleted
-- elsewhere is gone from here in the same moment.
create table memory_thing (
  memory_id uuid not null references memory on delete cascade,
  place integer not null check (place >= 0),
  post_id uuid references post on delete cascade,
  turn_id uuid references turn on delete cascade,
  letter_id uuid references letter on delete cascade,
  -- The owner's own file. It has no other place. No cascade: a file must never lose the row that knows where it is.
  media_id uuid unique references media,
  primary key (memory_id, place),
  check (num_nonnulls(post_id, turn_id, letter_id, media_id) = 1),
  unique (memory_id, post_id),
  unique (memory_id, turn_id),
  unique (memory_id, letter_id)
);
create index on memory_thing (post_id);
create index on memory_thing (turn_id);
create index on memory_thing (letter_id);

alter table memory enable row level security;
alter table memory_circle enable row level security;
alter table memory_thing enable row level security;
