-- Where somebody pinned this circle, among those on top of their own Home. Nobody else is told.
alter table circle_member add column pin smallint check (pin between 1 and 3);
