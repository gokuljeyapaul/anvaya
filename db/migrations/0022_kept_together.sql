-- Several people can keep the same word. It stays for as long as anybody does.
create table word_keeper (
  word_id uuid not null references kept_word on delete cascade,
  person_id uuid not null references person,
  kept_at timestamptz not null default now(),
  primary key (word_id, person_id)
);
create index on word_keeper (person_id);
insert into word_keeper (word_id, person_id, kept_at) select id, kept_by, created_at from kept_word;
alter table kept_word drop column kept_by;
alter table word_keeper enable row level security;

-- Others are told that a post was corrected, never when.
alter table post add column changed boolean not null default false;
