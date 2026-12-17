-- push-send is woken by the database with pg_net (free Supabase extension).
-- Local test databases without pg_net skip it; push_wake() then does nothing.
do $$
begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net is not available here: push wake-ups are off';
end $$;
