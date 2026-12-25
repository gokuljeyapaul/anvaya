-- Goes up each time one of somebody's ways in is replaced or removed. Whatever began with an older number opens nothing.
create sequence ways_in_change as integer;
alter table person add column ways_in_changed integer not null default 0;

-- Its owner sees when it was made, and so whether somebody else made it.
alter table recovery_code add column made_at timestamptz not null default now();

-- What a phone is asked to sign says itself what it is for and until when, signed with our own secret. So only those that
-- were answered rightly are kept, until their end, and none is good twice.
delete from passkey_challenge;
alter table passkey_challenge drop column good_for, drop column login_id;

-- A phone on which somebody came in with their password, so that what strangers guess doesn't stop them there. It opens
-- nothing, and goes when their ways in change.
create table known_phone (
  -- Only a fingerprint of what the phone keeps.
  phone_hash text not null check (phone_hash ~ '^[0-9a-f]{64}$'),
  person_id uuid not null references person on delete cascade,
  -- The email they came in with, as only our own secret can make it.
  account text not null,
  last_used_at timestamptz not null default now(),
  primary key (phone_hash, person_id)
);
create index on known_phone (person_id, last_used_at);

alter table known_phone enable row level security;
