-- One person talking to the voice helper on one phone, for a few minutes. Never what they said to it. The people, the
-- circle and the recording are looked up again before anything is sent, so nothing has to hold on to them.
create table helper_conversation (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references person,
  -- A fingerprint of the session on that phone, so it has one conversation at a time.
  session_hash text not null unique check (session_hash ~ '^[0-9a-f]{64}$'),
  ends_at timestamptz not null,
  -- What it waits for.
  step text not null default 'words' check (step in ('words', 'recording', 'choice', 'yes')),
  kind text check (kind in ('question', 'letter')),
  -- Whom they may choose from, while it waits for a choice.
  offered uuid[] not null default '{}',
  to_id uuid,
  circle_id uuid,
  -- The recording that waits for their yes, and a name for just this one, so a yes can't mean another.
  recording_id uuid,
  pending_id uuid,
  check (step <> 'yes' or num_nonnulls(kind, to_id, circle_id, recording_id, pending_id) = 5),
  check (step <> 'recording' or num_nonnulls(kind, to_id, circle_id) = 3),
  check (step <> 'choice' or kind is not null)
);
create index on helper_conversation (person_id);
create index on helper_conversation (ends_at);

alter table helper_conversation enable row level security;

-- How much one person used the voice helper on one day in India, so that nobody uses up the family's money. Never what
-- they said. A row goes once its day is over.
create table helper_day (
  person_id uuid not null references person,
  day date not null,
  said integer not null default 0 check (said >= 0),
  opened integer not null default 0 check (opened >= 0),
  primary key (person_id, day)
);
create index on helper_day (day);

alter table helper_day enable row level security;
