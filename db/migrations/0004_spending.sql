-- One row per day in India. Kept apart from job, so deleting a story never gives the day's money back.
create table spending (
  day date primary key,
  paise integer not null check (paise >= 0)
);
alter table spending enable row level security;

alter table job drop column cost_paise;
alter table job add column started_at timestamptz;
