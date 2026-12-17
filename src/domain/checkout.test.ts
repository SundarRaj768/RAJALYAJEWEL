import { describe, expect, it } from 'vitest';
import { DEFAULT_CHECKOUT, quoteCart, validateCheckoutSettings } from './checkout';
import { CASES, caseCoupon, FIXTURE } from './checkout.cases';
import type { Key } from './checkout.cases';

const find = (id: string) => (id in FIXTURE ? { id, ...FIXTURE[id as Key], category: 'cat' } : undefined);
const run = (name: string) => {
  const c = CASES.find((x) => x.name === name)!;
  return quoteCart(c.items.map(({ key, ...rest }) => ({ product_id: key, ...rest })), find, c.settings, c.state, caseCoupon(c.coupon, 'cat'));
};

describe('quoteCart', () => {
  it('stays closed with the default settings: nothing is assumed', () => {
    const q = run('one piece, store closed and no delivery charge (defaults)');
    expect(q.can_checkout).toBe(false);
    expect(q.problems).toEqual(['ordering_closed', 'shipping_not_set']);
    expect(q.shipping_minor).toBeNull();
    expect(q.tax_minor).toBeNull();
  });
  it('prices from the catalogue and adds delivery', () => {
    const q = run('ready to order');
    expect(q.subtotal_minor).toBe(2 * 1_250_000 + 4_999_900);
    expect(q.shipping_minor).toBe(15_000);
    expect(q.total_minor).toBe(2 * 1_250_000 + 4_999_900 + 15_000);
    expect(q.can_checkout).toBe(true);
  });
  it('gives free delivery above the threshold', () => {
    expect(run('free delivery above a threshold').shipping_minor).toBe(0);
  });
  it('checks stock, made-to-order and quantities', () => {
    expect(run('more than in stock').lines[0].problem).toBe('not_enough_stock');
    expect(run('out of stock').lines[0].problem).toBe('out_of_stock');
    expect(run('made to order with no stock is fine').can_checkout).toBe(true);
    expect(run('quantity 0').lines[0].problem).toBe('bad_quantity');
    expect(run('quantity 10').lines[0].problem).toBe('bad_quantity');
    expect(run('unknown product').lines[0].problem).toBe('unavailable');
  });
  it('merges the same piece', () => {
    const q = run('the same piece twice is merged');
    expect(q.lines).toHaveLength(1);
    expect(q.lines[0].quantity).toBe(2);
    expect(run('merged quantity over stock').lines[0].problem).toBe('not_enough_stock');
  });
  it('never uses the browser price', () => {
    const q = run('browser price is ignored, change is flagged');
    expect(q.lines[0].unit_price_minor).toBe(1_250_000);
    expect(q.lines[0].problem).toBe('price_changed');
    expect(q.lines[0].previous_price_minor).toBe(100);
    expect(q.can_checkout).toBe(false);
    expect(run('browser price matches').can_checkout).toBe(true);
  });
  it('shows GST only for a registered business', () => {
    const inc = run('GST included in prices');
    expect(inc.tax_included).toBe(true);
    // 3% inside ₹12,500 = ₹364.08 and inside ₹49,999 = ₹1,456.28
    expect(inc.tax_minor).toBe(36_408 + 145_628);
    expect(inc.total_minor).toBe(1_250_000 + 4_999_900 + 15_000);
    const add = run('GST added on top');
    expect(add.tax_minor).toBe(37_500);
    expect(add.total_minor).toBe(1_250_000 + 37_500 + 15_000);
  });
  it('checks the delivery state and smallest order', () => {
    expect(run('state not served').problems).toContain('state_not_served');
    expect(run('state served').can_checkout).toBe(true);
    expect(run('below the smallest order').problems).toContain('below_minimum');
  });
  it('applies coupons on the server side only, with all their rules', () => {
    const ten = run('coupon: 10% off');
    expect(ten.discount_minor).toBe(Math.floor((1_250_000 + 4_999_900) / 10));
    expect(ten.total_minor).toBe(1_250_000 + 4_999_900 - ten.discount_minor + 15_000);
    expect(ten.coupon).toEqual({ code: 'TEN', discount_minor: ten.discount_minor, problem: null });
    expect(run('coupon: percent off with a cap').discount_minor).toBe(500_000);
    expect(run('coupon: fixed amount').discount_minor).toBe(100_000);
    for (const [name, problem] of [['coupon: fixed amount below its minimum order', 'min_order'], ['coupon: expired', 'expired'], ['coupon: not started', 'not_started'],
      ['coupon: switched off', 'invalid'], ['coupon: unknown code', 'invalid'], ['coupon: for other categories only', 'not_eligible']] as const) {
      const q = run(name);
      expect(q.coupon?.problem).toBe(problem);
      expect(q.discount_minor).toBe(0);
      expect(q.can_checkout).toBe(true); // a code that does not apply never blocks ordering
    }
    expect(run('coupon: for this category').discount_minor).toBe(Math.floor(1_250_000 * 0.15));
  });
  it('a coupon lowers the total used for free delivery and the GST', () => {
    const q = run('coupon: lowers free-delivery total and GST');
    expect(q.discount_minor).toBe(624_990);
    expect(q.shipping_minor).toBe(15_000); // 62,49,900 − 6,24,990 is below 60,00,000
    // GST inside the discounted lines: ₹11,250 → ₹327.67 and ₹44,999.10 → ₹1,310.65
    expect(q.tax_minor).toBe(32_767 + 131_065);
  });
  it('validates owner settings', () => {
    expect(validateCheckoutSettings({ ...DEFAULT_CHECKOUT, checkout_enabled: true })).toHaveProperty('checkout_enabled');
    expect(validateCheckoutSettings({ ...DEFAULT_CHECKOUT, shipping_fee_minor: -1 })).toHaveProperty('shipping_fee_minor');
    expect(validateCheckoutSettings({ ...DEFAULT_CHECKOUT, shipping_fee_minor: 0, checkout_enabled: true })).toHaveProperty('checkout_enabled');
    expect(validateCheckoutSettings({ ...DEFAULT_CHECKOUT, shipping_fee_minor: 0, checkout_enabled: true, cod_enabled: true })).toEqual({});
    expect(validateCheckoutSettings({ ...DEFAULT_CHECKOUT, upi_enabled: true })).toHaveProperty('upi_id');
    expect(validateCheckoutSettings({ ...DEFAULT_CHECKOUT, upi_enabled: true, upi_id: 'shop@okhdfcbank' })).toEqual({});
    expect(validateCheckoutSettings({ ...DEFAULT_CHECKOUT, upi_id: 'not a upi id' })).toHaveProperty('upi_id');
  });
});
