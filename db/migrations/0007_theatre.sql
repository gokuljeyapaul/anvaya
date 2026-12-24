-- What a person decided about a show. Kept apart from derived, which holds only what AI made.
create table show_choice (
  turn_id uuid primary key references turn on delete cascade,
  status text not null check (status in ('approved', 'off')),
  keep_scenes integer[] not null,
  chosen_by uuid not null references person,
  chosen_at timestamptz not null default now()
);
alter table show_choice enable row level security;
