-- Postgres would compile our longer questions first, which takes seconds, and saves nothing for so few rows.
do $$
begin
  if exists (select from pg_roles where rolname = 'anvaya_app') then alter role anvaya_app set jit = off; end if;
exception when insufficient_privilege then
  raise notice 'Whoever owns anvaya_app has to run: alter role anvaya_app set jit = off';
end $$;
