-- What was only somebody's own, and whatever is for a child, waits before others see it.

-- `shared_at` says since when this circle can see it, and may lie ahead: until then, nobody but its author knows of it.
-- Only the database's own clock writes it and compares it, so two servers can never disagree about a moment.
-- `told_at` says when open screens there heard that something is new. Null while it waits or is being checked.
alter table post_circle add column told_at timestamptz;
alter table memory_circle add column told_at timestamptz;
update post_circle set told_at = now();
update memory_circle set told_at = now();
create index on post_circle (shared_at) where told_at is null;
create index on memory_circle (shared_at) where told_at is null;

-- A letter for a child: until then, its reader doesn't even get an envelope.
alter table letter add column opens_at timestamptz not null default now();
