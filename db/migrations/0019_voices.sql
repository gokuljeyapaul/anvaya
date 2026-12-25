-- A sample of somebody's voice, recorded for this and for nothing else.
alter table media drop constraint media_kind_check;
alter table media add constraint media_kind_check
  check (kind in ('voice', 'picture', 'video', 'page', 'voice_sample'));

-- Whose voice may be copied. Without a row here, nobody's.
create table voice (
  person_id uuid primary key references person,
  -- No cascade: a file must never lose the row that knows where it is.
  media_id uuid not null unique references media,
  agreed_at timestamptz not null default now()
);

-- In which circles.
create table voice_circle (
  person_id uuid not null references voice,
  circle_id uuid not null references circle,
  primary key (person_id, circle_id)
);
create index on voice_circle (circle_id);

-- Something read aloud for a circle: a tale from our shelf, or a story somebody told.
create table reading (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references circle,
  tale_id text check (tale_id <> ''),
  turn_id uuid references turn,
  language text not null,
  -- Null for the standard voice.
  voice_of uuid,
  -- Null once they have closed their account.
  asked_by uuid references person,
  created_at timestamptz not null default now(),
  -- Null until there is something to hear.
  made_at timestamptz,
  check (num_nonnulls(tale_id, turn_id) = 1),
  -- So a copied voice can't be kept anywhere it isn't lent. No cascade: its file has to be listed first.
  foreign key (voice_of, circle_id) references voice_circle (person_id, circle_id),
  unique nulls not distinct (circle_id, tale_id, turn_id, language, voice_of)
);
create index on reading (circle_id, created_at);
create index on reading (turn_id);
create index on reading (voice_of);
create index on reading (asked_by);

-- Work still to do for them. A finished one is deleted.
create table reading_job (
  reading_id uuid primary key references reading on delete cascade,
  status text not null default 'waiting' check (status in ('waiting', 'running', 'failed', 'daily_limit')),
  -- How many pieces are paid for and kept.
  pieces integer not null default 0 check (pieces >= 0),
  -- What kind of sound they are.
  content_type text,
  -- How often somebody took it, which tells whether it is still theirs.
  takes integer not null default 0,
  -- How often in a row it was taken without getting any further.
  misses integer not null default 0,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index on reading_job (created_at) where status <> 'failed';

-- Inviting somebody opens what is private between the two, but it isn't a yes to a copied voice. False is the safe side.
alter table member_confirmation add column said_themselves boolean not null default false;
-- Until now both were kept alike, so a yes from somebody who invited them counts as no more than that.
update member_confirmation said set said_themselves = true
 where not said.is_them
    or not exists (
         select 1 from circle_member place
          where place.circle_id = said.circle_id and place.person_id = said.person_id and place.invited_by = said.said_by)
   and not exists (
         select 1 from invitation
          where invitation.circle_id = said.circle_id and invitation.person_id = said.person_id
            and invitation.invited_by = said.said_by and invitation.joined_at is not null);

alter table voice enable row level security;
alter table voice_circle enable row level security;
alter table reading enable row level security;
alter table reading_job enable row level security;
