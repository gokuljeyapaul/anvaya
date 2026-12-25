-- When its owner last changed a memory. A phone that saw it before that has to look again, or it would take out what
-- another phone has put in. In milliseconds, because that is how apps are told, and they say it back.
alter table memory add column changed_at timestamptz not null default date_trunc('milliseconds', now());
