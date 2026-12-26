-- An admin's last answer about a child was no: that holds as well, whatever its author makes of it, until an admin takes
-- exactly that back. A name can still become another one.
create or replace function child_case_waits() returns trigger language plpgsql as $$ begin
  if (tg_op = 'INSERT' or old.status <> 'fine') and (exists (
    select 1 from admin_case where thing_id = new.thing_id
       and (is_ordered or (why = 'child' and decision = 'waiting' and stands is distinct from 'open')))
    or (select kind not in ('person', 'circle', 'thread') and why = 'child' and stands = 'closed' from admin_case
         where thing_id = new.thing_id and (why = 'child' or child_case_id is not null)
         order by opened_at desc, id desc limit 1))
  then raise exception 'Only an admin can open this';
  end if;
  return null;
end $$;
