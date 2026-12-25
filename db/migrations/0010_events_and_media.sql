-- Something that happened, saved together with the thing itself. It holds ids only, never a family's words.
create table event (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('media_arrived')),
  thing_id uuid not null,
  attempts integer not null default 0,
  -- Moved ahead while someone works on it, so an interrupted worker's events come back.
  next_try_at timestamptz not null default now(),
  -- Given up on. Kept, so that someone can look into it.
  set_aside_at timestamptz,
  created_at timestamptz not null default now()
);
create index on event (id) where set_aside_at is null;

-- One file from a family. Only the file at "path" is ever shown. "upload_path" is where the phone puts it.
create table media (
  id uuid primary key,
  -- No cascade: a file must never lose the row that knows where it is.
  owner_id uuid not null references person,
  kind text not null check (kind in ('voice', 'picture', 'video', 'page')),
  content_type text not null,
  -- What the phone promised, then what really arrived. Null for a recording that hasn't.
  bytes bigint check (bytes > 0),
  status text not null default 'waiting' check (status in ('waiting', 'ready', 'refused')),
  upload_path text not null unique,
  path text not null unique,
  created_at timestamptz not null default now(),
  arrived_at timestamptz,
  -- The row stays until its upload link has ended, because a file may still land there.
  deleted_at timestamptz,
  upload_ended boolean not null default false
);
create index on media (owner_id);
create index on media (created_at);

alter table person add column picture_id uuid references media;
create index on person (picture_id);
create index on turn (audio_path);

alter table event enable row level security;
alter table media enable row level security;
