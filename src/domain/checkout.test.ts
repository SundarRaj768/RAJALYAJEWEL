import { describe, expect, it } from 'vitest';
import { DEFAULT_CHECKOUT, quoteCart, validateCheckoutSettings } from './checkout';
import { CASES, FIXTURE } from './checkout.cases';
import type { Key } from './checkout.cases';

const find = (id: string) => (id in FIXTURE ? { id, ...FIXTURE[id as Key] } : undefined);
const run = (name: string) => {
  const c = CASES.find((x) => x.name === name)!;
  return quoteCart(c.items.map(({ key, ...rest }) => ({ product_id: key, ...rest })), find, c.settings, c.state);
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
