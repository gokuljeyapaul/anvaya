-- Whoever ran a circle is now a core member of it, and can share that with others.
alter table circle_member drop constraint circle_member_role_check;
update circle_member set role = 'core' where role = 'organiser';
alter table circle_member add constraint circle_member_role_check check (role in ('core', 'member'));

-- Typed in by the person, never taken from their phone.
alter table person
  add column city_name text check (city_name <> ''),
  add column city_country text check (city_country ~ '^[A-Z]{2}$'),
  add column time_zone text check (time_zone <> ''),
  add constraint person_city_has_a_country check ((city_name is null) = (city_country is null));
