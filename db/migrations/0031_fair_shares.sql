-- What AI cost for one person on one day in India, so that nobody uses up the family's money. No reference to the
-- person, because a call that is still being paid for may outlive them. A row goes once its day is over.
create table spending_share (
  person_id uuid not null,
  day date not null,
  paise integer not null check (paise >= 0),
  primary key (person_id, day)
);
create index on spending_share (day);

-- When something was last done for a person in each queue. Whoever has waited longest is next. Goes after a day.
create table served (
  person_id uuid not null,
  queue text not null check (queue in ('event', 'story', 'letter', 'reading')),
  at timestamptz not null,
  primary key (person_id, queue)
);
create index on served (at);

alter table spending_share enable row level security;
alter table served enable row level security;

-- Who asked for a translation, and so whose share it is taken from.
alter table letter_job add column asked_by uuid references person on delete set null;
create index on letter_job (asked_by);

-- A recording that is too long for AI, or whose length nobody can tell, is kept, and plays.
alter table job drop constraint job_status_check;
alter table job add constraint job_status_check
  check (status in ('waiting', 'running', 'done', 'failed', 'daily_limit', 'too_long', 'unknown_length'));
alter table letter_job drop constraint letter_job_status_check;
alter table letter_job add constraint letter_job_status_check
  check (status in ('waiting', 'running', 'failed', 'daily_limit', 'too_long', 'unknown_length'));
