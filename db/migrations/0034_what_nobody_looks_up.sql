-- Nobody ever read this: who is what to whom is said by the names people use.
drop table relationship;

-- These are looked up whenever somebody leaves, closes their account, or opens a private link.
create index on thread (asked_by);
create index on thread (teller_id);
create index on turn (author_id);
create index on link (thread_id);
create index on link (person_id);
create index on invitation (circle_id);
create index on invitation (person_id);
