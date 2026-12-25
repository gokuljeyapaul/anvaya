-- Whether a story can become a show. Kept, so trying the scenes again never means paying to judge it again.
alter table derived
  drop constraint derived_kind_check,
  add constraint derived_kind_check
    check (kind in ('transcript', 'translation', 'suggestions', 'judgement', 'scenes', 'read_aloud'));
