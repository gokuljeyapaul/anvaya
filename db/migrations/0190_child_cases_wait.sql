-- An order stands about exactly this. Only its own case lifts it, also when a child is asked about in there as well.
alter table admin_case add column is_ordered boolean not null default false;
update admin_case set is_ordered = true where why = 'order' and stands = 'closed';
-- What an order closed hangs on its own case from now on, beside what was said about a child, which hangs on the thing.
update closed_file set because_of = coalesce((select id from admin_case where thing_id = because_of and why = 'order'
                                               order by opened_at desc limit 1), because_of)
 where about is null;

-- Nothing opens what a child case waits for or an order is about, whoever tries: only an admin's answer to that case.
create function child_case_waits() returns trigger language plpgsql as $$ begin
  if (tg_op = 'INSERT' or old.status <> 'fine') and exists (
    select 1 from admin_case where thing_id = new.thing_id
       and (is_ordered or (why = 'child' and decision = 'waiting' and stands is distinct from 'open')))
  then raise exception 'Only an admin can open this';
  end if;
  return null;
end $$;
create trigger child_case_waits after insert or update of status on safety_check
  for each row when (new.status = 'fine') execute function child_case_waits();
