-- How long a voice lasts, counted by us and not taken from the file. Null until it is ready, and when it can't be told.
alter table media add column seconds integer check (seconds >= 0);

-- How much one person sent on one day in India, so that nobody fills the storage. It also counts what they deleted
-- since. A row goes once its day is over.
create table upload_day (
  person_id uuid not null references person,
  day date not null,
  files integer not null default 0 check (files >= 0),
  bytes bigint not null default 0 check (bytes >= 0),
  primary key (person_id, day)
);
create index on upload_day (day);

alter table upload_day enable row level security;

-- A made-up id that the storage beside this database has too. While they differ, no file is taken for lost.
create table storage_pair (
  only_one boolean primary key default true check (only_one),
  id uuid not null default gen_random_uuid()
);
alter table storage_pair enable row level security;
