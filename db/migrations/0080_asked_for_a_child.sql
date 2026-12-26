-- The child that somebody asked a question for. The question stays when the profile goes.
alter table turn add column child_id uuid references child on delete set null;
create index on turn (child_id);
