-- Why an admin decided so, from a short list. Nobody but the two admins ever reads it, and lines from before have none.
alter table admin_record add column reason text
  check (reason in ('harmless', 'does_harm', 'without_a_yes', 'about_a_child', 'the_law', 'not_sure')),
  add constraint admin_record_reason_of_a_decision
  check (reason is null or did in ('let_through', 'kept_closed', 'shut'));
