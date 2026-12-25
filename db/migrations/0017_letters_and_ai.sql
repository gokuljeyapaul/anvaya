-- The language a letter is in, so it can be translated. Null for older ones: then it is the one its writer uses.
alter table letter add column language text;
-- Where AI got the words, before their writer corrected them. Null when somebody typed them.
alter table letter add column text_from text check (text_from in ('speech', 'pages'));

-- A letter that is spoken or handwritten, before it is sent. Sending it deletes this.
create table letter_draft (
  id uuid primary key default gen_random_uuid(),
  writer_id uuid not null references person,
  source text not null check (source in ('speech', 'pages')),
  language text not null,
  created_at timestamptz not null default now()
);
create index on letter_draft (writer_id);
create index on letter_draft (created_at);

create table letter_draft_media (
  draft_id uuid not null references letter_draft on delete cascade,
  place integer not null check (place >= 0),
  -- One file belongs to one draft.
  media_id uuid not null unique references media,
  primary key (draft_id, place)
);

-- What AI made for one draft, or of one letter in another language. Safe to delete.
create table letter_made (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid unique references letter_draft on delete cascade,
  letter_id uuid references letter on delete cascade,
  language text not null,
  text text not null,
  -- What the writer may have crossed out. Only they are ever asked.
  doubtful text[] not null default '{}',
  created_at timestamptz not null default now(),
  check (num_nonnulls(draft_id, letter_id) = 1),
  unique (letter_id, language)
);

-- Work still to do for them. A finished one is deleted.
create table letter_job (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('dictate', 'read_pages', 'translate', 'forget')),
  draft_id uuid unique references letter_draft on delete cascade,
  letter_id uuid references letter on delete cascade,
  language text,
  status text not null default 'waiting' check (status in ('waiting', 'running', 'failed', 'daily_limit')),
  -- The outside job already paid for. The same pages always give the same one.
  external_id text,
  -- Just before a dictation is paid for, until its id is known. Nobody can ask for that id again.
  began_at timestamptz,
  -- How often somebody took it, which tells whether it is still theirs.
  takes integer not null default 0,
  -- How often its paid work was started, and how often in a row something went wrong since.
  starts integer not null default 0,
  misses integer not null default 0,
  wait_until timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  -- To have a recording forgotten, nobody needs to know whose it was.
  check (num_nonnulls(draft_id, letter_id) = case when kind = 'forget' then 0 else 1 end),
  check (kind <> 'forget' or external_id is not null),
  unique (letter_id, language)
);
create index on letter_job (wait_until) where status <> 'failed';

alter table letter_draft enable row level security;
alter table letter_draft_media enable row level security;
alter table letter_made enable row level security;
alter table letter_job enable row level security;
