create table person (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  language text not null,
  -- Null until they join. A person can tell a story before having a login.
  login_id uuid unique,
  created_at timestamptz not null default now()
);

create table circle (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> ''),
  created_at timestamptz not null default now()
);

create table circle_member (
  circle_id uuid not null references circle on delete cascade,
  person_id uuid not null references person on delete cascade,
  role text not null check (role in ('organiser', 'member')),
  added_at timestamptz not null default now(),
  removed_at timestamptz,
  primary key (circle_id, person_id)
);
create index on circle_member (person_id);

create table relationship (
  circle_id uuid not null,
  person_id uuid not null,
  relative_id uuid not null check (relative_id <> person_id),
  kind text not null check (kind in ('parent', 'child', 'partner', 'sibling', 'grandparent', 'grandchild', 'other')),
  primary key (circle_id, person_id, relative_id),
  foreign key (circle_id, person_id) references circle_member on delete cascade,
  foreign key (circle_id, relative_id) references circle_member on delete cascade
);

-- What one person calls another, such as "Appa".
create table call_name (
  circle_id uuid not null,
  caller_id uuid not null,
  person_id uuid not null,
  name text not null check (name <> ''),
  primary key (circle_id, caller_id, person_id),
  foreign key (circle_id, caller_id) references circle_member on delete cascade,
  foreign key (circle_id, person_id) references circle_member on delete cascade
);

create table invitation (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null references circle on delete cascade,
  person_id uuid not null references person on delete cascade,
  invited_by uuid not null references person on delete cascade,
  email text not null check (email = lower(email)),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  joined_at timestamptz,
  declined_at timestamptz,
  created_at timestamptz not null default now(),
  constraint invitation_answered_once check (joined_at is null or declined_at is null)
);

-- No policies: only the backend may read or write.
alter table person enable row level security;
alter table circle enable row level security;
alter table circle_member enable row level security;
alter table relationship enable row level security;
alter table call_name enable row level security;
alter table invitation enable row level security;
