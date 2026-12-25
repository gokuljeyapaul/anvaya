-- A child has no row in person, so nothing that lists, asks or writes to people can reach one.
create table child (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null,
  -- The core member who said that they are the parent or guardian.
  guardian_id uuid not null,
  name text not null check (name <> ''),
  age_band text not null check (age_band in ('0-3', '4-6', '7-9', '10-12')),
  created_at timestamptz not null default now(),
  foreign key (circle_id, guardian_id) references circle_member on delete cascade
);
create index on child (guardian_id);
create index on child (circle_id, guardian_id);

-- The stories their adult looked at and put there.
create table child_shelf (
  child_id uuid not null references child on delete cascade,
  turn_id uuid not null references turn on delete cascade,
  title text not null check (title <> ''),
  -- A fingerprint of what the adult saw. While the story no longer matches it, the child can't open it.
  seen text not null check (seen ~ '^[0-9a-f]{64}$'),
  added_at timestamptz not null default now(),
  primary key (child_id, turn_id)
);
create index on child_shelf (turn_id);

-- A phone in a child's hand, by the fingerprint of its session. A session has one row at most, so it can't both become a
-- child's view and be replaced by signing in again.
create table child_view (
  session_hash text primary key check (session_hash ~ '^[0-9a-f]{64}$'),
  -- Whose session it is.
  guardian_id uuid not null references person on delete cascade,
  -- Null once the profile has gone, or another session has taken its place. The row stays, and the session is over.
  child_id uuid references child on delete set null,
  -- No session lasts longer than this.
  expires_at timestamptz not null default now() + interval '90 days'
);
create index on child_view (guardian_id);
create index on child_view (child_id);
create index on child_view (expires_at);

-- No policies: only the backend may read or write.
alter table child enable row level security;
alter table child_shelf enable row level security;
alter table child_view enable row level security;
