-- A question that somebody asks for their child waits before others see it, like a post or a letter for one.

-- Until then nobody but whoever asked knows of it. By the database's own clock, as with `shared_at`. Null for everything
-- that never waited, and again once whoever may hear it was told that it is there.
alter table turn add column opens_at timestamptz;
create index on turn (opens_at) where opens_at is not null;
