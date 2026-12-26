-- What waits for one of the two admins, or was decided by one: a thing, as it was then. When its author changes it, that
-- is another thing to look at. It says nothing of what is in it.
create table admin_case (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  thing_id uuid not null,
  -- The fingerprint of what this is about, as in `safety_check`.
  content text not null,
  -- While the thing is there, so that this goes with it. Null for what has to outlive it: a child, an order from the
  -- authorities, and whatever an account or a circle was closed for.
  check_id uuid references safety_check on delete cascade,
  child_case_id uuid references child_case,
  -- What each file was, one for each path in there.
  file_kinds text[] not null default '{}',
  -- Points at nobody, because it may outlive them.
  author_id uuid,
  -- Whoever had reported it when this began, so that taking a report back lets nobody decide about it.
  reported_by uuid[] not null default '{}',
  -- Where it was shared then, so that taking it out of there afterwards changes nothing.
  circle_ids uuid[] not null default '{}',
  why text not null check (why in ('disputed', 'reported', 'order', 'child')),
  about text,
  -- Of the models that looked at it, in the words of `SafetyReason`.
  reasons text[] not null default '{}',
  disputes smallint not null default 0 check (disputes between 0 and 2),
  -- Its author has disputed it since the last decision.
  is_disputed boolean not null default false,
  decision text not null default 'waiting' check (decision in ('waiting', 'open', 'closed')),
  -- What an admin decided last about exactly this. It holds also while this waits once more, unless somebody has closed
  -- it since by saying that it is about a child.
  stands text check (stands in ('open', 'closed')),
  -- Whoever has said that exactly this is about a child. Each of them closes it so only once.
  said_child uuid[] not null default '{}',
  -- Of the children that it was made for.
  guardian_ids uuid[] not null default '{}',
  -- One more whenever somebody adds something, so that nobody decides about more than they saw.
  version int not null default 1,
  opened_at timestamptz not null default now(),
  unique (thing_id, content)
);
create index on admin_case (check_id);
create index on admin_case (child_case_id);
create index on admin_case (opened_at) where decision = 'waiting';
create index if not exists safety_check_thing_id_idx on safety_check (thing_id);

-- An account or its circles, closed because of a case. For good takes a second admin.
create table admin_closure (
  case_id uuid not null references admin_case on delete cascade,
  of text not null check (of in ('account', 'circle')),
  state text not null default 'for_now' check (state in ('for_now', 'waits_for_the_other_admin', 'for_good')),
  -- Whose account it closed. Points at nobody, as in `admin_case`. Null for a circle.
  person_id uuid,
  -- Who asked for good first.
  asked_by uuid,
  primary key (case_id, of)
);
create index on admin_closure (person_id);

-- Whoever has ever reported it, also when they took that back. They never decide about it.
alter table safety_check add column reporters uuid[] not null default '{}';
update safety_check set reporters = array(select by_id from report where check_id = safety_check.id and by_id is not null);
-- An admin has let it through since. Then it counts no more, also when its author changes a word.
alter table report add column answered boolean not null default false;
-- Whoever said that this file is about a child, and those of them who had an answer from an admin. They are heard again,
-- but close it nowhere a second time, whatever it is in.
alter table closed_file
  add column said_by uuid[] not null default '{}',
  add column answered uuid[] not null default '{}';
update closed_file set said_by = array[by_id] where by_id is not null;
-- The fingerprint of what is looked at with it, but isn't in it. When that changes it is looked at again, and what an
-- admin decided about the rest still holds.
alter table safety_check add column beside text not null default '';
-- What it was before its author disputed it, so that taking the reports back opens it all the same.
alter table safety_check add column disputed_from text;
-- What was looked at with it, but isn't in it: what somebody is called. Admins aren't shown that.
alter table child_case add column besides text;

-- What was closed because of a child before there were admins, each as it was then. It says nothing of when somebody has
-- changed it since.
insert into admin_case (kind, thing_id, content, author_id, why, about, child_case_id, reported_by, circle_ids, guardian_ids, file_kinds)
select kept.kind, kept.thing_id, case when kept.is_last then coalesce(looked.content, kept.id::text) else kept.id::text end, kept.author_id, 'child', 'child_sexual', kept.id,
       array(select by_id from report where check_id = looked.id and by_id is not null),
       array(select circle_id from post_circle where post_id = kept.thing_id
             union select circle_id from memory_circle where memory_id = kept.thing_id
             union select circle_id from letter where id = kept.thing_id
             union select circle_id from thread join turn on turn.thread_id = thread.id where turn.id = kept.thing_id
             union select circle_id from circle_member where person_id = kept.thing_id and removed_at is null
             union select id from circle where id = kept.thing_id
             union select circle_id from thread where id = kept.thing_id
             union select circle_id from invitation where id = kept.thing_id),
       -- A question for a child comes with another migration, which may be there already.
       array(select guardian_id from child where id in (select child_id from post where id = kept.thing_id
                                                        union select child_id from letter where id = kept.thing_id
                                                        union select (to_jsonb(asked) ->> 'child_id')::uuid from turn asked
                                                                left join turn this on this.id = kept.thing_id
                                                               where asked.thread_id in (kept.thing_id, this.thread_id))),
       array(select coalesce((select media.kind from media where media.path = file.path limit 1), 'picture')
               from unnest(kept.paths) with ordinality as file (path, place) order by place)
  from (select *, row_number() over (partition by thing_id order by found_at desc, id) = 1 as is_last from child_case) kept
  left join safety_check looked
    on looked.thing_id = kept.thing_id and looked.about = 'child_sexual' and looked.status in ('held', 'for_admin');

alter table person add column shut_at timestamptz;
-- Everybody who was in the circle was taken out at this very moment, and comes back when it opens again.
alter table circle add column shut_at timestamptz;

-- Apart from everybody's own sessions, and only for minutes.
create table admin_session (
  token_hash text primary key,
  person_id uuid not null unique references person on delete cascade,
  -- The session of the family's app that it was opened in. It ends with that one.
  session_hash text not null,
  expires_at timestamptz not null default now() + interval '15 minutes'
);

-- What admins did. It points at nothing, so nothing that goes can change it.
create table admin_record (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default clock_timestamp(),
  by_id uuid not null,
  did text not null check (did in
    ('came_in', 'looked', 'asked_who', 'let_through', 'kept_closed', 'shut', 'opened_again', 'took_order')),
  case_id uuid,
  because text check (because in ('police_report', 'court_order', 'child_in_danger')),
  in_their_circle boolean not null default false,
  -- What was closed or opened again, and whether they asked for it to be for good.
  of text check (of in ('account', 'circle')),
  for_good boolean,
  -- Whose it was, so that no admin ever reads a line about something of their own.
  whose uuid[] not null default '{}',
  constraint admin_record_says_why check ((did = 'asked_who') = (because is not null))
);
create index on admin_record (at);

create function admin_record_stays() returns trigger language plpgsql as $$ begin
  raise exception 'What admins did can not be changed or deleted';
end $$;
create trigger admin_record_stays before update or delete on admin_record
  for each row execute function admin_record_stays();

alter table safety_check drop constraint safety_check_status_check;
alter table safety_check add constraint safety_check_status_check
  check (status in ('checking', 'waiting', 'too_long', 'taken_back', 'unsure', 'held', 'reported', 'for_admin', 'disputed', 'fine'));
alter table event drop constraint event_kind_check;
alter table event add constraint event_kind_check
  check (kind in ('media_arrived', 'account_closed', 'letter_landed', 'invited', 'something_left', 'case_waits'));

alter table admin_case enable row level security;
alter table admin_closure enable row level security;
alter table admin_session enable row level security;
alter table admin_record enable row level security;

-- The login of the running app, where there is one already. It can add to what admins did, and not change it.
do $$ declare ours text; begin
  if not exists (select from pg_roles where rolname = 'anvaya_app') then return; end if;
  foreach ours in array array['admin_case', 'admin_closure', 'admin_session', 'admin_record'] loop
    execute format('grant select, insert, update, delete on public.%I to anvaya_app', ours);
    execute format('create policy the_app on public.%I to anvaya_app using (true) with check (true)', ours);
  end loop;
  revoke update, delete on public.admin_record from anvaya_app;
end $$;
