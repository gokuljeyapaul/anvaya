-- Someone new to the circle becomes a person only when they join, so ignoring an invitation leaves nobody behind.
alter table invitation
  alter column person_id drop not null,
  add column name text check (name <> ''),
  add column call_name text check (call_name <> ''),
  add column language text,
  add constraint invitation_is_for_someone
    check (person_id is not null or (name is not null and call_name is not null and language is not null));

-- A story told before having a login may move to its teller's own account. Nothing else about it ever changes.
create or replace function keep_original() returns trigger language plpgsql as $$
begin
  if (new.audio_path, new.text, new.thread_id) is distinct from (old.audio_path, old.text, old.thread_id)
    or (new.author_id <> old.author_id
        and exists (select 1 from person where id = old.author_id and login_id is not null))
  then
    raise exception 'An original recording is never changed';
  end if;
  return new;
end $$;

-- Files whose turn is gone. Each stays listed until storage confirms it was removed.
create table file_to_delete (
  path text primary key,
  created_at timestamptz not null default now()
);
alter table file_to_delete enable row level security;
