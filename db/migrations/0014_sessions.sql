-- Supabase checks passwords. Who is signed in is ours, so nobody waits for it to be recognised.
create table session (
  -- Only a fingerprint: nobody who reads this can sign in with it.
  token_hash text primary key,
  -- A login at Supabase, so there is nothing here to point to.
  login_id uuid not null,
  -- As long as its cookie.
  expires_at timestamptz not null default now() + interval '90 days'
);
create index on session (login_id);
create index on session (expires_at);

-- A link to choose a new password.
create table password_reset (
  token_hash text primary key,
  login_id uuid not null,
  expires_at timestamptz not null default now() + interval '1 hour'
);
create index on password_reset (login_id);

alter table session enable row level security;
alter table password_reset enable row level security;
