-- A question that somebody asks for their child waits before others see it, like a post or a letter for one.

-- Until then nobody but whoever asked knows of it. By the database's own clock, as with `shared_at`. Null for everything
-- that never waited, and again once whoever may hear it was told that it is there.
alter table turn add column opens_at timestamptz;
create index on turn (opens_at) where opens_at is not null;

-- A yes to sharing counts once, and only for the words it was given for. Every circle that it was ever said for, as often
-- as it was said, and how often a post was changed. A memory has `changed_at` for that.
alter table post add column shared_before uuid[] not null default '{}', add column changes integer not null default 0;
alter table memory add column shared_before uuid[] not null default '{}';
