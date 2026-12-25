-- Rings open screens after what was changed is saved. A ring that didn't get through is tried again every minute.

-- When this person's screens were told to ask. Null until then. The live line itself never hears what has changed.
alter table change add column rung_at timestamptz;
create index on change (created_at) where rung_at is null;
