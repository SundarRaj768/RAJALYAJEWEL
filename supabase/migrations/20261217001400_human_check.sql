-- Bot protection (Cloudflare Turnstile, free). The browser solves Turnstile; the `human-check` Edge Function verifies
-- it with Cloudflare and returns a short-lived signed pass; the database accepts new orders, return requests and
-- reviews only with a valid, unused pass (sent as the `x-human` request header). Switched on by `private.settings`.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.settings (key text primary key, value text not null);
create table if not exists private.human_nonces (nonce text primary key, used_at timestamptz not null default now());
insert into private.settings (key, value) values ('human_check_required', 'false') on conflict do nothing;

create or replace function public.human_ok(p_purpose text) returns boolean
language plpgsql security definer set search_path = public, extensions, private as $$
declare
  tok text;
  parts text[];
  secret text;
  expected text;
begin
  if coalesce((select value from private.settings where key = 'human_check_required'), 'false') <> 'true' then return true; end if;
  select value into secret from private.settings where key = 'human_secret';
  if secret is null then return false; end if;
  begin
    tok := current_setting('request.headers', true)::json ->> 'x-human';
  exception when others then tok := null;
  end;
  if tok is null then return false; end if;
  parts := string_to_array(tok, '.');
  if array_length(parts, 1) <> 4 or parts[3] <> p_purpose or parts[1] !~ '^[0-9a-f]{32}$' or parts[2] !~ '^[0-9]{10}$' then return false; end if;
  if parts[2]::bigint < extract(epoch from now())::bigint then return false; end if;
  expected := encode(hmac(parts[1] || '.' || parts[2] || '.' || parts[3], secret, 'sha256'), 'hex');
  if expected <> parts[4] then return false; end if;
  -- one pass, one use
  insert into private.human_nonces (nonce) values (parts[1]) on conflict do nothing;
  if not found then return false; end if;
  delete from private.human_nonces where used_at < now() - interval '1 day';
  return true;
end $$;
revoke execute on function public.human_ok(text) from public, anon, authenticated;

create or replace function public.require_human() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.human_ok(tg_argv[0]) then
    raise exception 'human_check: Please confirm you are not a robot and try again' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.require_human() from public, anon, authenticated;

create trigger orders_human before insert on public.orders for each row execute function public.require_human('order');
create trigger return_requests_human before insert on public.return_requests for each row execute function public.require_human('return');
create trigger product_reviews_human before insert on public.product_reviews for each row execute function public.require_human('review');
