-- From one person to another, or to everyone in a circle.
create table letter (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references person,
  -- Null once the circle has closed. Only a letter to one person outlives its circle.
  circle_id uuid references circle on delete set null,
  to_everyone boolean not null,
  text text check (text <> ''),
  -- No default here or below: the backend's own clock decides everything about letters.
  sent_at timestamptz not null,
  -- Its sender has removed their own copy.
  removed_at timestamptz
);
create index on letter (from_id);
create index on letter (circle_id);

-- One for each person it goes to.
create table letter_delivery (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references letter on delete cascade,
  person_id uuid not null references person,
  lands_at timestamptz not null,
  -- The day it is then where they lived when it was sent.
  lands_on date not null,
  -- Somebody left before it landed, so it never will.
  stopped_at timestamptz,
  -- A worker saw that it had landed. From then on it has, whatever the clock of another worker says.
  told_at timestamptz,
  -- Its reader has removed their own copy.
  removed_at timestamptz,
  unique (letter_id, person_id),
  constraint letter_never_lands_once_stopped check (stopped_at is null or (told_at is null and removed_at is null))
);
create index on letter_delivery (person_id);
create index on letter_delivery (lands_at) where told_at is null and stopped_at is null;

create table letter_media (
  letter_id uuid not null references letter on delete cascade,
  place integer not null check (place >= 0),
  -- One file belongs to one letter.
  media_id uuid not null unique references media,
  primary key (letter_id, place)
);

alter table letter enable row level security;
alter table letter_delivery enable row level security;
alter table letter_media enable row level security;

alter table event drop constraint event_kind_check;
alter table event add constraint event_kind_check check (kind in ('media_arrived', 'account_closed', 'letter_landed'));
