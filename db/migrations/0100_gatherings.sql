-- A question with everything that belongs to it. Each question that is here already is a gathering of its own.
alter table thread
  add column gathering_id uuid not null default gen_random_uuid(),
  -- What somebody added to the story in that thread, without being asked.
  add column side_of uuid references thread on delete set null,
  -- What made them ask.
  add column started_from uuid references thread on delete set null,
  -- The same question, put to somebody who couldn't answer. Only one other person is asked instead.
  add column instead_of uuid unique references thread on delete set null;
create index on thread (gathering_id);
create index on thread (side_of) where side_of is not null;
create index on thread (started_from) where started_from is not null;
