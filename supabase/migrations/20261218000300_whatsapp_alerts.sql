-- WhatsApp alerts for the owner, through Meta's official WhatsApp Cloud API (each message is charged by Meta;
-- the owner approved this). Only the owner's own number is messaged, never shoppers, and never marketing:
--   - a new order is placed;
--   - a shopper sends their UPI payment details (the order waits for the owner to check the account).
-- The database only queues what happened; the wa-send Edge Function writes and sends the message with a
-- template the owner had approved by Meta. Sent rows are deleted. Off until the owner turns it on
-- (private.settings wa_enabled), after adding the Cloud API secrets to the Edge Function.

create table public.whatsapp_outbox (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('new_order', 'payment_sent', 'test')),
  order_id uuid references public.orders (id) on delete cascade,
  created_at timestamptz not null default now(),
  attempts int not null default 0,
  last_error text not null default '' check (length(last_error) <= 300),
  claimed_at timestamptz,
  check ((kind = 'test') = (order_id is null))
);
create index whatsapp_outbox_pending_idx on public.whatsapp_outbox (created_at) where attempts < 5;
alter table public.whatsapp_outbox enable row level security;
revoke all on public.whatsapp_outbox from anon, authenticated;
insert into private.settings (key, value) values ('wa_enabled', 'false'), ('wa_url', '') on conflict do nothing;

create or replace function public.wa_on() returns boolean
language sql stable security definer set search_path = public, private as $$
  select coalesce((select value from private.settings where key = 'wa_enabled'), 'false') = 'true'
$$;
revoke execute on function public.wa_on() from public, anon, authenticated;

-- wake the sender; fire-and-forget through pg_net
create or replace function public.wa_wake() returns void
language plpgsql security definer set search_path = public, private as $$
declare u text := (select value from private.settings where key = 'wa_url');
begin
  if not public.wa_on() or coalesce(u, '') = '' then return; end if;
  if to_regproc('net.http_post') is not null then
    execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := ''{"Content-Type":"application/json"}''::jsonb)' using u;
  end if;
end $$;
revoke execute on function public.wa_wake() from public, anon, authenticated;

create or replace function public.wa_on_new_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.wa_on() then
    insert into public.whatsapp_outbox (kind, order_id) values ('new_order', new.id);
    perform public.wa_wake();
  end if;
  return new;
end $$;
revoke execute on function public.wa_on_new_order() from public, anon, authenticated;
create trigger orders_whatsapp after insert on public.orders for each row execute function public.wa_on_new_order();

-- the shopper sent UPI payment details: the order now waits for the owner to check the account
create or replace function public.wa_on_payment_sent() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.wa_on() and new.payment_status = 'pending_verification' and old.payment_status is distinct from 'pending_verification' then
    insert into public.whatsapp_outbox (kind, order_id) values ('payment_sent', new.id);
    perform public.wa_wake();
  end if;
  return new;
end $$;
revoke execute on function public.wa_on_payment_sent() from public, anon, authenticated;
create trigger orders_whatsapp_payment after update of payment_status on public.orders for each row execute function public.wa_on_payment_sent();

-- the sender claims rows atomically (two wake-ups never send twice); a claim older than 5 minutes is released
create or replace function public.wa_claim(p_limit int default 50)
returns setof public.whatsapp_outbox
language sql security definer set search_path = public as $$
  update public.whatsapp_outbox set claimed_at = now()
  where id in (
    select id from public.whatsapp_outbox
    where attempts < 5 and (claimed_at is null or claimed_at < now() - interval '5 minutes')
    order by id limit least(greatest(p_limit, 1), 100)
    for update skip locked
  )
  returning *
$$;
revoke execute on function public.wa_claim(int) from public, anon, authenticated;
grant execute on function public.wa_claim(int) to service_role;

create or replace function public.wa_failed(p_ids bigint[], p_error text)
returns void
language sql security definer set search_path = public as $$
  update public.whatsapp_outbox set attempts = attempts + 1, last_error = left(coalesce(p_error, ''), 300), claimed_at = null where id = any (p_ids)
$$;
revoke execute on function public.wa_failed(bigint[], text) from public, anon, authenticated;
grant execute on function public.wa_failed(bigint[], text) to service_role;

-- Admin: on or off, anything waiting or stuck (no order details returned)
create or replace function public.wa_status() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not public.is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'enabled', public.wa_on(),
    'queued', (select count(*) from public.whatsapp_outbox where attempts < 5),
    'failed', (select count(*) from public.whatsapp_outbox where attempts >= 5),
    'last_error', (select last_error from public.whatsapp_outbox where last_error <> '' order by id desc limit 1)
  );
end $$;
revoke execute on function public.wa_status() from public, anon;
grant execute on function public.wa_status() to authenticated;

-- Owner: turn the alerts on (with this project's wa-send address) or off
create or replace function public.wa_set_enabled(p_on boolean, p_url text default null) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if not public.has_role('owner') then raise exception 'Only the owner can change WhatsApp alerts' using errcode = '42501'; end if;
  if p_on then
    if coalesce(p_url, '') !~ '^https://[a-z0-9]{10,40}\.supabase\.co/functions/v1/wa-send$' then
      raise exception 'The WhatsApp sender address is not valid' using errcode = '22023';
    end if;
    update private.settings set value = p_url where key = 'wa_url';
  end if;
  update private.settings set value = case when p_on then 'true' else 'false' end where key = 'wa_enabled';
  if not p_on then delete from public.whatsapp_outbox; end if; -- nothing old is sent when it is turned on again
end $$;
revoke execute on function public.wa_set_enabled(boolean, text) from public, anon;
grant execute on function public.wa_set_enabled(boolean, text) to authenticated;

-- Owner: send a test alert to the owner's WhatsApp (at most 3 waiting at once)
create or replace function public.wa_test() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('owner') then raise exception 'Only the owner can send a test message' using errcode = '42501'; end if;
  if not public.wa_on() then raise exception 'Turn WhatsApp alerts on first' using errcode = '22023'; end if;
  if (select count(*) from public.whatsapp_outbox where kind = 'test' and attempts < 5) >= 3 then
    raise exception 'A test message is already on its way' using errcode = '22023';
  end if;
  insert into public.whatsapp_outbox (kind) values ('test');
  perform public.wa_wake();
end $$;
revoke execute on function public.wa_test() from public, anon;
grant execute on function public.wa_test() to authenticated;
