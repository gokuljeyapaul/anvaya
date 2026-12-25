-- Everybody who answers through the private links of one person has one share together, beside that person's own. Or one
-- stranger could make as many links as they like, open them all, and have a share for each.
alter table upload_day
  add column by_links boolean not null default false,
  drop constraint upload_day_pkey,
  add primary key (person_id, day, by_links);
alter table spending_share
  add column by_links boolean not null default false,
  drop constraint spending_share_pkey,
  add primary key (person_id, day, by_links);
