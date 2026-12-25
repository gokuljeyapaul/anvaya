-- How often something secret was guessed wrong, so that guessing can be stopped.
create table guess (
  -- Whose guesses these are: an account, an address or both. Made with our own secret, so nobody can work out which.
  key text primary key,
  tries integer not null,
  -- From then on it counts for nothing.
  ends_at timestamptz not null
);
create index on guess (ends_at);

alter table guess enable row level security;

-- Emails are sent for events, so none is lost when the email service is busy.
alter table event drop constraint event_kind_check;
alter table event add constraint event_kind_check
  check (kind in ('media_arrived', 'account_closed', 'letter_landed', 'invited', 'something_left'));
