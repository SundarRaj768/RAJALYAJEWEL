-- Order emails (transactional only, never marketing), sent by the email-send Edge Function through the store's own
-- SMTP mailbox (free Gmail SMTP). The database only queues *what happened*; the function writes the email from the
-- order itself, so no email bodies or addresses beyond the queue row are kept, and sent rows are deleted.
--
-- Off until the owner has set the SMTP secrets: private.settings email_enabled = 'true'.

create table public.email_outbox (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('order_placed', 'order_update', 'staff_new_order', 'test')),
  order_id uuid references public.orders (id) on delete cascade,
  event_id uuid references public.order_events (id) on delete cascade,
  to_email text not null check (to_email ~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$' and length(to_email) <= 200),
  created_at timestamptz not null default now(),
  attempts int not null default 0,
  last_error text not null default '' check (length(last_error) <= 300),
  check ((kind = 'test') = (order_id is null))
);
create index email_outbox_pending_idx on public.email_outbox (created_at) where attempts < 5;
alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from anon, authenticated;

insert into private.settings (key, value) values ('email_enabled', 'false'), ('email_url', '') on conflict do nothing;

-- wake the sender (only when switched on); the request is fire-and-forget through pg_net
create or replace function public.email_wake() returns void
language plpgsql security definer set search_path = public, private as $$
declare u text := (select value from private.settings where key = 'email_url');
begin
  if coalesce((select value from private.settings where key = 'email_enabled'), 'false') <> 'true' or coalesce(u, '') = '' then return; end if;
  if to_regproc('net.http_post') is not null then
    execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := ''{"Content-Type":"application/json"}''::jsonb)' using u;
  end if;
end $$;
revoke execute on function public.email_wake() from public, anon, authenticated;

-- order update emails go to the shopper unless their account has them turned off (guests: the order's email)
create or replace function public.email_wants_updates(o public.orders) returns boolean
language sql stable security definer set search_path = public as $$
  select o.user_id is null
      or coalesce((select c.order_updates_email from public.customer_profiles c where c.user_id = o.user_id), true)
$$;
revoke execute on function public.email_wants_updates(public.orders) from public, anon, authenticated;

create or replace function public.email_on_new_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.email_wants_updates(new) then
    insert into public.email_outbox (kind, order_id, to_email) values ('order_placed', new.id, lower(new.contact_email));
  end if;
  -- the owners hear about every new order
  insert into public.email_outbox (kind, order_id, to_email)
  select distinct 'staff_new_order', new.id, lower(u.email)
  from public.user_roles r join auth.users u on u.id = r.user_id
  where r.role = 'owner' and u.email ~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$';
  perform public.email_wake();
  return new;
end $$;
revoke execute on function public.email_on_new_order() from public, anon, authenticated;
create trigger orders_email after insert on public.orders for each row execute function public.email_on_new_order();

-- every update the shopper can see on their order page (status, payment, shipping, returns, refunds)
create or replace function public.email_on_order_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  if not new.visible_to_customer or new.kind = 'placed' then return new; end if;
  select * into o from public.orders where id = new.order_id;
  if o.id is null or not public.email_wants_updates(o) then return new; end if;
  insert into public.email_outbox (kind, order_id, event_id, to_email) values ('order_update', o.id, new.id, lower(o.contact_email));
  perform public.email_wake();
  return new;
end $$;
revoke execute on function public.email_on_order_event() from public, anon, authenticated;
create trigger order_events_email after insert on public.order_events for each row execute function public.email_on_order_event();

-- Admin: is email on, is anything stuck (no addresses or bodies returned)
create or replace function public.email_status() returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not public.is_staff() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'enabled', coalesce((select value from private.settings where key = 'email_enabled'), 'false') = 'true',
    'queued', (select count(*) from public.email_outbox where attempts < 5),
    'failed', (select count(*) from public.email_outbox where attempts >= 5),
    'last_error', (select last_error from public.email_outbox where last_error <> '' order by id desc limit 1)
  );
end $$;
revoke execute on function public.email_status() from public, anon;
grant execute on function public.email_status() to authenticated;

-- Owner: send a test email to their own sign-in address (at most 3 waiting at once)
create or replace function public.email_test() returns text
language plpgsql security definer set search_path = public, auth as $$
declare e text;
begin
  if not public.has_role('owner') then raise exception 'Only the owner can send a test email' using errcode = '42501'; end if;
  select lower(email) into e from auth.users where id = auth.uid();
  if e is null then raise exception 'Your account has no email address' using errcode = '22023'; end if;
  if (select count(*) from public.email_outbox where kind = 'test' and attempts < 5) >= 3 then
    raise exception 'A test email is already on its way' using errcode = '22023';
  end if;
  insert into public.email_outbox (kind, to_email) values ('test', e);
  perform public.email_wake();
  return e;
end $$;
revoke execute on function public.email_test() from public, anon;
grant execute on function public.email_test() to authenticated;
