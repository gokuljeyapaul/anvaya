-- What the two people talking call their conversation. A new one stays apart until it was looked at, as with a name.
alter table thread
  add column title text check (title <> ''),
  add column titled_by uuid references person on delete set null,
  -- Of the title that others see. Whoever gave the one that waits is told `wanted_at` instead.
  add column titled_at timestamptz not null default date_trunc('milliseconds', now()),
  add column wanted_title text check (wanted_title <> ''),
  add column wanted_at timestamptz,
  add constraint thread_wants_a_title_since check ((wanted_title is null) = (wanted_at is null));
create index on thread (titled_by);

alter table safety_check
  add column thread_id uuid unique references thread on delete cascade,
  drop constraint safety_check_of_one_thing,
  drop column kind,
  drop column thing_id;
alter table safety_check
  add column kind text not null generated always as (case
    when post_id is not null then 'post' when letter_id is not null then 'letter'
    when memory_id is not null then 'memory' when turn_id is not null then 'turn'
    when person_id is not null then 'person' when circle_id is not null then 'circle'
    when thread_id is not null then 'thread' else 'invitation' end) stored,
  add column thing_id uuid not null generated always as
    (coalesce(post_id, letter_id, memory_id, turn_id, person_id, circle_id, thread_id, invitation_id)) stored,
  add constraint safety_check_of_one_thing
    check (num_nonnulls(post_id, letter_id, memory_id, turn_id, person_id, circle_id, thread_id, invitation_id) = 1);
-- Any index on `thing_id` went with it, and a change with a lower number may have made this one.
create index if not exists safety_check_thing_id_idx on safety_check (thing_id);
