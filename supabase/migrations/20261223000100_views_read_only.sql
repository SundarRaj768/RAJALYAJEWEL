-- Security fix: the public_* views are for reading only.
-- Simple views over one table are "updatable" in Postgres, and Supabase grants every role all privileges by
-- default, so a visitor could have written through a view (for example changed checkout settings or website
-- text) with the view owner's rights, skipping row level security. Take every write privilege away from the
-- API roles on every view in the public schema; reading stays as it was.
do $$
declare v record;
begin
  for v in select table_name from information_schema.views where table_schema = 'public' loop
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated, public', v.table_name);
  end loop;
end $$;
-- (A database test checks that no public view can be written to, so a new view cannot bring this back.)
