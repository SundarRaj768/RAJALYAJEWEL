-- Hardening from the Supabase security advisor (first live run, 16 Dec 2026).

-- Fixed search_path on trigger functions.
alter function public.touch_row() set search_path = public;
alter function public.product_publish_stamp() set search_path = public;
alter function public.guard_soft_delete() set search_path = public;
alter function public.guard_publish() set search_path = public;
alter function public.guard_category_delete() set search_path = public;

-- Role helpers are only needed by signed-in staff (RLS policies run as the caller).
revoke execute on function public.current_app_role(), public.has_role(public.app_role[]), public.is_staff() from public, anon;
grant execute on function public.current_app_role(), public.has_role(public.app_role[]), public.is_staff() to authenticated;

-- Trigger-only functions are never called through the API.
revoke execute on function public.keep_one_owner(), public.protect_profile_flags(), public.guard_soft_delete(),
  public.guard_publish(), public.guard_category_delete(), public.touch_row(), public.product_publish_stamp()
  from public, anon, authenticated;

-- Note: the public_* views intentionally run as their owner. They are the only thing anonymous visitors can read,
-- they expose a fixed list of safe columns of active rows, and they never include purchase costs.
