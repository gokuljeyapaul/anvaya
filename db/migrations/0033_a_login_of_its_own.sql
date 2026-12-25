-- The running app gets a login of its own. It reads and writes rows, and can't change a table or see what else is here.
-- A role belongs to all databases of a server, so another one, or Set up, may have made it already.
do $$ begin
  create role anvaya_app login;
exception when duplicate_object or unique_violation then null;
end $$;

grant usage on schema public to anvaya_app;
-- One that comes later needs this too.
grant usage, select on all sequences in schema public to anvaya_app;

-- Row security lets nobody in. This lets in exactly this login. A table that comes later needs the same two lines.
do $$ declare ours text; begin
  for ours in select tablename from pg_tables where schemaname = 'public' loop
    execute format('grant select, insert, update, delete on public.%I to anvaya_app', ours);
    execute format('create policy the_app on public.%I to anvaya_app using (true) with check (true)', ours);
  end loop;
end $$;
