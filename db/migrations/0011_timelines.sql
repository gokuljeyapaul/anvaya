-- Something somebody wrote, with or without pictures. Only they see it until they share it.
create table post (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references person,
  text text check (text <> ''),
  -- When it happened, as exactly as anyone knows: a year, a month or a day.
  happened_year integer check (happened_year between 1 and 9999),
  happened_month integer check (happened_month between 1 and 12),
  happened_day integer check (happened_day between 1 and 31),
  created_at timestamptz not null default now(),
  constraint post_month_has_a_year check (happened_month is null or happened_year is not null),
  constraint post_day_has_a_month check (happened_day is null or happened_month is not null)
);
create index on post (author_id);

-- Which circles see it, and since when.
create table post_circle (
  post_id uuid not null references post on delete cascade,
  circle_id uuid not null references circle on delete cascade,
  shared_at timestamptz not null default now(),
  primary key (post_id, circle_id)
);
create index on post_circle (circle_id);

create table post_media (
  post_id uuid not null references post on delete cascade,
  place integer not null check (place >= 0),
  -- One file belongs to one post.
  media_id uuid not null unique references media,
  primary key (post_id, place)
);

-- Signs the places where pages of a timeline go on. One row, made when first needed. Never shown or logged.
create table timeline_key (
  only_one boolean primary key default true check (only_one),
  secret text not null check (secret ~ '^[0-9a-f]{64}$')
);

-- For the rest of the circle, a story arrives when its speaker is confirmed.
alter table turn add column speaker_confirmed_at timestamptz;
-- Nobody wrote down when, so the day it was told has to do.
update turn set speaker_confirmed_at = created_at where speaker_confirmed_by is not null;
alter table turn add constraint turn_confirmed_by_someone_at_some_time
  check ((speaker_confirmed_by is null) = (speaker_confirmed_at is null));

alter table post enable row level security;
alter table post_circle enable row level security;
alter table post_media enable row level security;
alter table timeline_key enable row level security;
