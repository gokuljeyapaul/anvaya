-- What somebody has opened, so that it isn't new to them any more. Nobody else is ever told.
create table seen (
  person_id uuid not null references person on delete cascade,
  post_id uuid references post on delete cascade,
  letter_id uuid references letter on delete cascade,
  memory_id uuid references memory on delete cascade,
  check (num_nonnulls(post_id, letter_id, memory_id) = 1),
  unique (post_id, person_id),
  unique (letter_id, person_id),
  unique (memory_id, person_id)
);
create index on seen (person_id);
alter table seen enable row level security;

-- When they came into the circle, or came back. Nothing from before is new to them, unless it is for them alone.
alter table circle_member add column came_at timestamptz not null default now();
update circle_member set came_at = added_at;

-- What was there until today counts as opened, or everything ever shared would be new at once. Also what is
-- looked at again just now, or it would be the only old thing to light up once it is back, and so say what was held. Not
-- what was never open, nor letters to somebody who hasn't joined, or who still has to be known by whoever wrote it. How
-- far people heard a conversation was always kept.
insert into seen (person_id, post_id)
  select distinct mine.person_id, post.id from post
    join post_circle at on at.post_id = post.id and at.shared_at <= now()
    join circle_member mine on mine.circle_id = at.circle_id and mine.removed_at is null
    join person on person.id = mine.person_id and person.login_id is not null
   where mine.person_id <> post.author_id
     and exists (select 1 from safety_check where safety_check.post_id = post.id and opened_at <= now());
insert into seen (person_id, memory_id)
  select distinct mine.person_id, memory.id from memory
    join memory_circle at on at.memory_id = memory.id and at.shared_at <= now()
    join circle_member mine on mine.circle_id = at.circle_id and mine.removed_at is null
    join person on person.id = mine.person_id and person.login_id is not null
   where mine.person_id <> memory.owner_id
     and exists (select 1 from safety_check where safety_check.memory_id = memory.id and opened_at <= now());
insert into seen (person_id, letter_id)
  select came.person_id, letter.id from letter
    join letter_delivery came on came.letter_id = letter.id and came.lands_at <= now()
    join person on person.id = came.person_id and person.login_id is not null
   where came.person_id <> letter.from_id
     and (letter.to_everyone or not exists (
       select 1 from circle_member place
        where place.circle_id = letter.circle_id and place.person_id = came.person_id and place.was_here_before
          and not exists (
            select 1 from member_confirmation said
             where said.circle_id = place.circle_id and said.person_id = place.person_id
               and said.said_by = letter.from_id and said.is_them)))
     and exists (select 1 from safety_check where safety_check.letter_id = letter.id and opened_at <= now())
  on conflict do nothing;

do $$
begin
  if not exists (select from pg_roles where rolname = 'anvaya_app') then return; end if;
  grant select, insert, update, delete on public.seen to anvaya_app;
  create policy the_app on public.seen to anvaya_app using (true) with check (true);
end $$;
