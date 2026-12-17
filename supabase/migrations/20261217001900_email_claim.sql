-- Two wake-ups arriving together must never send the same email twice: the sender claims rows atomically.
-- A claim older than 5 minutes (a sender that died) is released.
alter table public.email_outbox add column claimed_at timestamptz;

create or replace function public.email_claim(p_limit int default 50)
returns setof public.email_outbox
language sql security definer set search_path = public as $$
  update public.email_outbox set claimed_at = now()
  where id in (
    select id from public.email_outbox
    where attempts < 5 and (claimed_at is null or claimed_at < now() - interval '5 minutes')
    order by id limit least(greatest(p_limit, 1), 100)
    for update skip locked
  )
  returning *
$$;
revoke execute on function public.email_claim(int) from public, anon, authenticated;
grant execute on function public.email_claim(int) to service_role;

-- a failed send: count the attempt, keep the reason, release the claim
create or replace function public.email_failed(p_ids bigint[], p_error text)
returns void
language sql security definer set search_path = public as $$
  update public.email_outbox set attempts = attempts + 1, last_error = left(coalesce(p_error, ''), 300), claimed_at = null where id = any (p_ids)
$$;
revoke execute on function public.email_failed(bigint[], text) from public, anon, authenticated;
grant execute on function public.email_failed(bigint[], text) to service_role;
