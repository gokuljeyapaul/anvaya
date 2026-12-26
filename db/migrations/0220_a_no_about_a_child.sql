-- When an admin said no to a child case. Each no holds, whatever its author makes of it, until a yes to that very case, or
-- to a child case about the same thing that was asked about after the no. A name can still become another one.
alter table admin_case add column said_no_at timestamptz;
create or replace function child_case_waits() returns trigger language plpgsql as $$ begin
  if (tg_op = 'INSERT' or old.status <> 'fine') and exists (
    select 1 from admin_case where thing_id = new.thing_id
       and (is_ordered or (why = 'child' and decision = 'waiting' and stands is distinct from 'open')
            or (said_no_at is not null and kind not in ('person', 'circle', 'thread', 'tag'))))
  then raise exception 'Only an admin can open this';
  end if;
  return null;
end $$;
