-- How long a phone stays in a child's hand. By the database's own clock, because the one of a phone can be wrong.
alter table child_view
  -- Nothing opens any more from then on. Null without a time limit.
  add column ends_at timestamptz,
  -- When a parent ended it from another phone, or signed that phone out from there. The phone stays locked.
  add column ended_at timestamptz;

-- What this parent chose the last time, for this child. The other parent has their own, and never sees this one.
alter table guardian
  add column time_limit text check (time_limit in ('10_minutes', '20_minutes', '30_minutes', 'no_limit'));
