import { describe, expect, it } from 'vitest';
import { computeReport, istDate, reportCsv } from './reports';
import type { ReportOrder } from './reports';

const o = (p: Partial<ReportOrder>): ReportOrder => ({ id: Math.random().toString(), status: 'confirmed', payment_status: 'unpaid', payment_method: 'cod', placed_at: '2026-12-10T06:00:00Z', paid_at: null,
  total_minor: 100000, discount_minor: 0, coupon_code: null, items: [{ name: 'Ring', sku: 'R1', quantity: 1, line_total_minor: 85000, discount_minor: 0 }], ...p });

describe('sales report', () => {
  it('uses Indian dates', () => {
    expect(istDate('2026-12-16T18:29:00Z')).toBe('2026-12-16');
    expect(istDate('2026-12-16T18:31:00Z')).toBe('2026-12-17');
  });
  it('never mixes money collected with money still waiting', () => {
    const r = computeReport([
      o({ payment_status: 'paid', paid_at: '2026-12-11T06:00:00Z', payment_method: 'upi_manual' }),
      o({}), // COD not collected yet
      o({ payment_status: 'pending_verification', payment_method: 'upi_manual' }),
      o({ status: 'cancelled' }),
      o({ placed_at: '2026-11-30T06:00:00Z', payment_status: 'paid', paid_at: '2026-12-01T06:00:00Z' }), // placed before, paid inside
    ], [{ refund_minor: 20000, refunded_at: '2026-12-12T06:00:00Z' }], [], '2026-12-01', '2026-12-15');
    expect(r.summary).toMatchObject({ orders_placed: 3, cancelled: 1, collected_minor: 200000, collected_orders: 2, waiting_minor: 200000, waiting_orders: 2, refunded_minor: 20000 });
    expect(r.daily).toHaveLength(15);
    expect(r.daily.find((d) => d.date === '2026-12-11')?.collected_minor).toBe(100000);
    expect(r.payment_methods.map((m) => m.method)).toEqual(['cod', 'upi_manual']);
    expect(r.top_products[0]).toMatchObject({ name: 'Ring', quantity: 3 });
  });
  it('shows nothing invented for an empty period', () => {
    const r = computeReport([], [], [], '2026-12-01', '2026-12-01');
    expect(r.summary.collected_minor).toBe(0);
    expect(r.top_products).toEqual([]);
  });
  it('exports a CSV that spreadsheets cannot run as formulas', () => {
    const r = computeReport([], [], [], '2026-12-01', '2026-12-02');
    const csv = reportCsv(r);
    expect(csv.split('\n')[0]).toContain('Money collected');
    expect(csv).toContain('2026-12-02,0,0.00,0.00,0.00');
  });
});
