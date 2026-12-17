-- Phase 4.8: sales report for staff. Days are Indian Standard Time. Money that has come in (orders confirmed
-- paid, by the day they were paid) is never mixed with money still waiting (unpaid / being checked / cash on delivery).
-- Product costs are not used or shown.

create or replace function public.sales_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  ist text := 'Asia/Kolkata';
begin
  if not public.has_role('owner', 'inventory_manager', 'viewer') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'Choose a range of up to one year' using errcode = '22023';
  end if;
  return (
    with placed as (
      select o.*, (o.placed_at at time zone ist)::date as d from public.orders o
      where (o.placed_at at time zone ist)::date between p_from and p_to
    ),
    live as (select * from placed where status <> 'cancelled'),
    paid as (
      select o.*, (o.paid_at at time zone ist)::date as d from public.orders o
      where o.paid_at is not null and o.payment_status in ('paid', 'refunded') and (o.paid_at at time zone ist)::date between p_from and p_to
    ),
    refunds as (
      select r.*, (r.refunded_at at time zone ist)::date as d from public.return_requests r
      where r.status = 'refunded' and (r.refunded_at at time zone ist)::date between p_from and p_to
    ),
    days as (select generate_series(p_from, p_to, interval '1 day')::date as d)
    select jsonb_build_object(
      'from', p_from, 'to', p_to,
      'summary', jsonb_build_object(
        'orders_placed', (select count(*) from live),
        'placed_minor', (select coalesce(sum(total_minor), 0) from live),
        'cancelled', (select count(*) from placed where status = 'cancelled'),
        'collected_minor', (select coalesce(sum(total_minor), 0) from paid),
        'collected_orders', (select count(*) from paid),
        'refunded_minor', (select coalesce(sum(refund_minor), 0) from refunds),
        'waiting_minor', (select coalesce(sum(total_minor), 0) from live where payment_status in ('unpaid', 'pending_verification')),
        'waiting_orders', (select count(*) from live where payment_status in ('unpaid', 'pending_verification')),
        'discount_minor', (select coalesce(sum(discount_minor), 0) from live),
        'returns_requested', (select count(*) from public.return_requests r where (r.created_at at time zone ist)::date between p_from and p_to)
      ),
      'daily', (select jsonb_agg(jsonb_build_object(
          'date', days.d,
          'orders', (select count(*) from live where live.d = days.d),
          'placed_minor', (select coalesce(sum(total_minor), 0) from live where live.d = days.d),
          'collected_minor', (select coalesce(sum(total_minor), 0) from paid where paid.d = days.d),
          'refunded_minor', (select coalesce(sum(refund_minor), 0) from refunds where refunds.d = days.d)
        ) order by days.d) from days),
      'top_products', (select coalesce(jsonb_agg(t order by t.value_minor desc, t.name), '[]') from (
          select i.name, i.sku, sum(i.quantity)::int as quantity, sum(i.line_total_minor - i.discount_minor)::bigint as value_minor
          from public.order_items i join live on live.id = i.order_id group by i.name, i.sku order by 4 desc, 1 limit 10) t),
      'payment_methods', (select coalesce(jsonb_agg(m order by m.method), '[]') from (
          select coalesce(live.payment_method::text, 'unknown') as method, count(*)::int as orders, sum(total_minor)::bigint as placed_minor,
                 coalesce(sum(total_minor) filter (where payment_status in ('paid', 'refunded')), 0)::bigint as paid_minor
          from live group by 1) m),
      'coupons', (select coalesce(jsonb_agg(c order by c.uses desc, c.code), '[]') from (
          select coupon_code as code, count(*)::int as uses, sum(discount_minor)::bigint as discount_minor
          from live where coupon_code is not null group by coupon_code) c)
    )
  );
end $$;
revoke execute on function public.sales_report(date, date) from public, anon;
grant execute on function public.sales_report(date, date) to authenticated;
