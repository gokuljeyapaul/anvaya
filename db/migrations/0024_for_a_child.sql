-- An adult's own post or letter, made for their child. Only the profile holds the nickname, so it goes with that.
alter table post add column child_id uuid references child on delete set null;
create index on post (child_id);
alter table letter add column child_id uuid references child on delete set null;
create index on letter (child_id);

-- A post can be spoken or handwritten too. Where AI got the words, before their writer corrected them.
alter table post add column text_from text check (text_from in ('speech', 'pages'));
