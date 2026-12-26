-- Rings open screens after what was changed is saved. A ring that didn't get through is tried again every minute.

-- When this person's screens were told to ask. Null until then. The live line itself never hears what has changed.
alter table change add column rung_at timestamptz;
-- It was tried, and nobody could be reached. Until it is made good, their screens ask often instead.
alter table change add column ring_failed boolean not null default false;
create index on change (person_id) where rung_at is null;
