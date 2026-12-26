-- Nothing opens what a child case waits for, whoever tries: only an admin's answer to that very case.
create function child_case_waits() returns trigger language plpgsql as $$ begin
  if (tg_op = 'INSERT' or old.status <> 'fine') and exists (
    select 1 from admin_case where thing_id = new.thing_id and why = 'child' and decision = 'waiting'
                               and stands is distinct from 'open')
  then raise exception 'A child case about this waits for an admin';
  end if;
  return null;
end $$;
create trigger child_case_waits after insert or update of status on safety_check
  for each row when (new.status = 'fine') execute function child_case_waits();
