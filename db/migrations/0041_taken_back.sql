-- `taken_back` is what its author stopped sharing before anybody had looked at it. Nothing was found in it, so nothing
-- in it is closed, and sharing it again begins another look.
alter table safety_check drop constraint safety_check_status_check;
alter table safety_check add constraint safety_check_status_check check
  (status in ('checking', 'waiting', 'too_long', 'taken_back', 'unsure', 'held', 'reported', 'for_admin', 'fine'));
