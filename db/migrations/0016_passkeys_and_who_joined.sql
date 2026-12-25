-- The public half of a passkey. The other half never leaves the phone, so nobody who reads this can sign in with it.
create table passkey (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references person on delete cascade,
  -- What the phone knows it by.
  credential_id text not null unique,
  public_key text not null,
  name text not null check (name <> ''),
  added_at timestamptz not null default now()
);
create index on passkey (person_id);

-- What a phone was asked to sign. It goes as soon as it is answered, whether rightly or not.
create table passkey_challenge (
  -- Only fingerprints, of the challenge and of what it is good for.
  challenge_hash text primary key check (challenge_hash ~ '^[0-9a-f]{64}$'),
  good_for text not null,
  -- The login that a new passkey will open. Null when one is only used.
  login_id uuid,
  expires_at timestamptz not null
);
create index on passkey_challenge (expires_at);

create table recovery_code (
  person_id uuid primary key references person on delete cascade,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$')
);

-- Whoever invites somebody by name only passes the link on.
alter table invitation alter column email drop not null;

-- Two things kept apart: nothing may open because whoever invited them has gone.
alter table circle_member
  add column invited_by uuid references person on delete set null,
  -- They joined as somebody who was in the circle already, with stories and letters of their own.
  add column was_here_before boolean not null default false;
create index on circle_member (invited_by);

-- What somebody said about a person who was here before they joined: "Yes, that's them", or "Not them".
create table member_confirmation (
  circle_id uuid not null,
  person_id uuid not null,
  said_by uuid not null check (said_by <> person_id),
  is_them boolean not null,
  primary key (circle_id, person_id, said_by),
  foreign key (circle_id, person_id) references circle_member on delete cascade,
  foreign key (circle_id, said_by) references circle_member on delete cascade
);
create index on member_confirmation (circle_id, said_by);

alter table passkey enable row level security;
alter table passkey_challenge enable row level security;
alter table recovery_code enable row level security;
alter table member_confirmation enable row level security;
