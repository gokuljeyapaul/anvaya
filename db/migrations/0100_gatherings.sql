-- A question with everything that belongs to it. Each question that is here already is a gathering of its own.
alter table thread
  add column gathering_id uuid not null default gen_random_uuid(),
  -- What somebody added to the story in that thread, without being asked.
  add column side_of uuid references thread on delete set null,
  -- The question that a side was first told under, however far below it. It stays for as long as the side is heard,
  -- also when that has become a story of its own.
  add column told_under uuid references thread on delete set null,
  -- What made them ask.
  add column started_from uuid references thread on delete set null,
  -- The same question, put to somebody else because whoever was asked first couldn't answer. Always the very first one,
  -- and who came how many after them, so that two at once can't both be next.
  add column instead_of uuid references thread on delete set null,
  add column instead_number integer check (instead_number > 0),
  add unique (instead_of, instead_number);
create index on thread (gathering_id);
create index on thread (side_of) where side_of is not null;
create index on thread (told_under) where told_under is not null;
create index on thread (started_from) where started_from is not null;
