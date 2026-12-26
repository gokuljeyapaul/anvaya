-- Who somebody says they are in one circle, and in which circles a child may be.

-- What somebody says of themselves, or what whoever invited them suggested. Everybody in the circle sees the first, and
-- only the person themselves the second. The parts are kept as they were said, for a family tree that somebody may want to
-- see one day. Nothing is worked out from them, and a row of one circle is never read for another.
create table tag (
  id uuid primary key default gen_random_uuid(),
  circle_id uuid not null,
  person_id uuid not null,
  is_suggestion boolean not null default false,
  -- Checked like a name: until the new words are fine, others see the ones from before.
  words text check (words <> ''),
  wanted_words text check (wanted_words <> ''),
  what text check (
    what in (
      'mum', 'dad', 'grandmother', 'grandfather', 'aunt', 'uncle', 'brother', 'sister', 'cousin', 'husband', 'wife', 'son',
      'daughter', 'friend', 'colleague', 'other'
    )
  ),
  -- Whose, if it is anybody's. When they go, only that goes: "Meera's dad" is then "dad". Leaving a circle keeps the row in
  -- circle_member, so whatever ends a membership clears these itself, and removes the tag of whoever left.
  of_person_id uuid,
  of_child_id uuid references child on delete set null,
  created_at timestamptz not null default now(),
  unique (circle_id, person_id, is_suggestion),
  foreign key (circle_id, person_id) references circle_member on delete cascade,
  foreign key (circle_id, of_person_id) references circle_member on delete set null (of_person_id),
  -- Neither, once it was taken away while there was something to remember of its words, such as what an admin decided. The
  -- row says nothing any more, and nobody reads it. Its id is what the check and the case are about.
  check (num_nonnulls(what, wanted_words) <= 1),
  check (words is null or wanted_words is not null),
  check (what is not null or (of_person_id is null and of_child_id is null)),
  check (of_person_id is null or of_child_id is null),
  check (of_person_id <> person_id)
);
create index on tag (circle_id, of_person_id);
create index on tag (of_child_id);

-- One or two people who look after a child. `agreed_at` is null for somebody who was asked, and `asked_by` for whoever made
-- the profile, or has it now that the other has gone. Nobody can take away the row of
-- another who has agreed.
create table guardian (
  child_id uuid not null references child on delete cascade,
  person_id uuid not null references person on delete cascade,
  asked_by uuid references person on delete set null,
  agreed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (child_id, person_id)
);
create index on guardian (person_id);
create index on guardian (asked_by);

-- The yes of one parent to one circle. A child is allowed where every parent who has agreed has one, and nowhere else.
create table child_circle (
  child_id uuid not null,
  circle_id uuid not null references circle on delete cascade,
  person_id uuid not null,
  -- False for somebody who became a parent while an admin had closed the circle, and neither said yes nor no to it. What is
  -- there for the child is hidden until they do, but nothing of it ends.
  has_answered boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (child_id, circle_id, person_id),
  foreign key (child_id, person_id) references guardian on delete cascade
);
create index on child_circle (circle_id, child_id);
create index on child_circle (child_id, person_id);
create index on child_circle (circle_id, child_id) where not has_answered;

alter table circle add column without_children boolean not null default false;

-- What whoever invites somebody suggests. It becomes a tag of its own once they are in, and names only who is still there.
alter table invitation
  add column tag_words text check (tag_words <> ''),
  add column tag_what text,
  add column tag_of_person_id uuid references person on delete set null,
  add column tag_of_child_id uuid references child on delete set null;
create index on invitation (tag_of_person_id);
create index on invitation (tag_of_child_id);

-- The yes to that circle was taken back. The question is its author's alone from then on, and whoever has the letter no
-- longer reads whom it was for. A new yes changes neither.
alter table turn add column is_kept_back boolean not null default false;
alter table letter add column is_nameless boolean not null default false;

-- No parent decides as an admin about what was ever made for a child of theirs, whoever it is for by now. So both are
-- remembered, and the database sees to it itself. Neither says anything of the child, nor has their id: once the profile has
-- gone, nothing leads from the mark back to them.
create function mark_of(child uuid) returns uuid language sql immutable as $$ select md5('was for ' || child)::uuid $$;
create table was_parent (
  child_mark uuid not null,
  person_id uuid not null references person on delete cascade,
  primary key (child_mark, person_id)
);
create index on was_parent (person_id);
alter table post add column was_for uuid[] not null default '{}';
alter table letter add column was_for uuid[] not null default '{}';
alter table turn add column was_for uuid[] not null default '{}';
alter table admin_case add column child_marks uuid[] not null default '{}';
update post set was_for = array[mark_of(child_id)] where child_id is not null;
update letter set was_for = array[mark_of(child_id)] where child_id is not null;
update turn set was_for = array[mark_of(child_id)] where child_id is not null;

create function remember_child() returns trigger language plpgsql as $$
begin
  if new.child_id is not null and not mark_of(new.child_id) = any(new.was_for) then
    new.was_for := array_append(new.was_for, mark_of(new.child_id));
  end if;
  return new;
end $$;
create trigger post_remembers_child before insert or update of child_id on post
  for each row execute function remember_child();
create trigger letter_remembers_child before insert or update of child_id on letter
  for each row execute function remember_child();
create trigger turn_remembers_child before insert or update of child_id on turn
  for each row execute function remember_child();

create function remember_parent() returns trigger language plpgsql as $$
begin
  if new.agreed_at is not null then
    insert into was_parent (child_mark, person_id) values (mark_of(new.child_id), new.person_id) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger guardian_was_parent after insert or update of agreed_at on guardian
  for each row execute function remember_parent();

-- Each parent has a shelf of their own for the child, because only they can hear everything on it.
alter table child_shelf add column put_by uuid references person on delete cascade;
update child_shelf set put_by = (select guardian_id from child where child.id = child_shelf.child_id);
alter table child_shelf alter column put_by set not null, drop constraint child_shelf_pkey,
  add primary key (child_id, put_by, turn_id);
create index on child_shelf (put_by);

-- What there is already. Whoever made a profile has said that they are the parent. And a circle is allowed only where they
-- have shared something for the child themselves: its people know the nickname from there. Not where the profile was only
-- made, and not for a letter, or a question that only the two who talk have heard.
insert into guardian (child_id, person_id, agreed_at) select id, guardian_id, created_at from child;
insert into child_circle (child_id, circle_id, person_id)
  select child.id, shared.circle_id, child.guardian_id
    from child
    join (select child_id, author_id, circle_id from post join post_circle on post_circle.post_id = post.id
          union select child_id, author_id, circle_id from turn join thread on thread.id = turn.thread_id
           where exists (select 1 from turn story where story.thread_id = thread.id and story.speaker_confirmed_by is not null)
      ) shared on shared.child_id = child.id and shared.author_id = child.guardian_id
    join circle_member on circle_member.circle_id = shared.circle_id
     and circle_member.person_id = child.guardian_id and circle_member.removed_at is null;

-- From now on `guardian` alone says whose a child is. `circle_id` is where the profile was made, and is empty once another
-- parent stays who isn't in it, so it no longer goes with somebody's place there.
alter table child
  drop column guardian_id,
  alter column circle_id drop not null,
  add foreign key (circle_id) references circle on delete set null;

-- Words in a tag are looked at, and can be reported, like a name. The two columns are worked out from the others, so they
-- are made anew to know of it.
alter table safety_check drop constraint safety_check_of_one_thing, drop column kind, drop column thing_id;
alter table safety_check
  add column tag_id uuid unique references tag on delete cascade,
  add column kind text not null generated always as (case
    when post_id is not null then 'post' when letter_id is not null then 'letter'
    when memory_id is not null then 'memory' when turn_id is not null then 'turn'
    when person_id is not null then 'person' when circle_id is not null then 'circle'
    when thread_id is not null then 'thread' when tag_id is not null then 'tag' else 'invitation' end) stored,
  add column thing_id uuid not null generated always as
    (coalesce(post_id, letter_id, memory_id, turn_id, person_id, circle_id, thread_id, tag_id, invitation_id)) stored,
  add constraint safety_check_of_one_thing
    check (num_nonnulls(post_id, letter_id, memory_id, turn_id, person_id, circle_id, thread_id, tag_id, invitation_id) = 1);
-- It went with the column.
create index safety_check_thing_id_idx on safety_check (thing_id);

alter table tag enable row level security;
alter table guardian enable row level security;
alter table child_circle enable row level security;
alter table was_parent enable row level security;

-- The login of the running app, where there is one already.
do $$ declare ours text; begin
  if not exists (select from pg_roles where rolname = 'anvaya_app') then return; end if;
  foreach ours in array array['tag', 'guardian', 'child_circle', 'was_parent'] loop
    execute format('grant select, insert, update, delete on public.%I to anvaya_app', ours);
    if not exists (select from pg_policies where schemaname = 'public' and tablename = ours and policyname = 'the_app')
      then execute format('create policy the_app on public.%I to anvaya_app using (true) with check (true)', ours);
    end if;
  end loop;
end $$;
