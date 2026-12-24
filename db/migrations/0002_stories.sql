create table thread (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null,
  asked_by uuid not null,
  teller_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (circle_id, asked_by) references circle_member,
  foreign key (circle_id, teller_id) references circle_member
);
create index on thread (circle_id);

create table turn (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references thread on delete cascade,
  author_id uuid not null references person,
  kind text not null check (kind in ('question', 'story', 'reply')),
  audio_path text,
  text text,
  speaker_confirmed_by uuid references person,
  created_at timestamptz not null default now(),
  constraint turn_says_something check (audio_path is not null or text is not null)
);
create index on turn (thread_id, created_at);

create function keep_original() returns trigger language plpgsql as $$
begin
  raise exception 'An original recording is never changed';
end $$;

create trigger turn_keeps_original
  before update of audio_path, text, author_id, thread_id on turn
  for each row execute function keep_original();

create table link (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references thread on delete cascade,
  person_id uuid not null references person on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);

alter table thread enable row level security;
alter table turn enable row level security;
alter table link enable row level security;
