-- When an account that an admin had closed was opened again, so that its owner is asked to look at the ways in.
alter table person add column opened_again_at timestamptz;
