import { describe, expect, it } from 'vitest';
import { buildInvoiceLines, financialYear, invoiceNumber, splitDiscount, validateInvoiceSettings, DEFAULT_INVOICE_SETTINGS } from './invoice';

describe('invoice rules', () => {
  it('financial year runs April to March in IST', () => {
    expect(financialYear('2026-12-17T10:00:00Z')).toBe('2026-27');
    expect(financialYear('2027-03-31T18:00:00Z')).toBe('2026-27'); // 31 Mar 23:30 IST
    expect(financialYear('2027-03-31T18:31:00Z')).toBe('2027-28'); // 1 Apr 00:01 IST
    expect(invoiceNumber('INV', '2026-27', 7)).toBe('INV/2026-27/0007');
  });
  it('checks the details without inventing any', () => {
    expect(Object.keys(validateInvoiceSettings(DEFAULT_INVOICE_SETTINGS))).toEqual(['legal_name', 'address', 'seller_state']);
    const ok = { ...DEFAULT_INVOICE_SETTINGS, legal_name: 'Rajalya Jewel', address: '1 Main Road, Madurai', seller_state: 'Tamil Nadu' };
    expect(validateInvoiceSettings(ok)).toEqual({});
    expect(validateInvoiceSettings({ ...ok, gstin: '33ABCDE1234F1Z5' })).toEqual({});
    expect(validateInvoiceSettings({ ...ok, gstin: '33ABCDE1234F1X5' }).gstin).toBeTruthy();
    expect(validateInvoiceSettings({ ...ok, default_hsn: '71' }).default_hsn).toBeTruthy();
  });
  it('splits a discount like checkout and keeps every paisa', () => {
    expect(splitDiscount([1000, 2000, 3000], [true, false, true], 100)).toEqual([25, 0, 75]);
    expect(splitDiscount([333, 333, 334], [true, true, true], 100).reduce((a, b) => a + b)).toBe(100);
    expect(splitDiscount([1000], [false], 100)).toEqual([0]);
  });
  it('CGST+SGST in state, IGST outside, no tax when not registered; totals match the tax paid', () => {
    const items = [
      { name: 'A', sku: 'A', hsn: null, quantity: 1, unit_price_minor: 103000, line_total_minor: 103000, discount_minor: 0, tax_rate_bp: 300 },
      { name: 'B', sku: 'B', hsn: null, quantity: 1, unit_price_minor: 51500, line_total_minor: 51500, discount_minor: 1500, tax_rate_bp: 300 },
    ];
    const intra = buildInvoiceLines(items, true, true, true, 4457, '7113');
    expect(intra.reduce((s, l) => s + l.cgst_minor + l.sgst_minor, 0)).toBe(4457);
    expect(intra.every((l) => l.igst_minor === 0 && l.hsn === '7113')).toBe(true);
    expect(intra.reduce((s, l) => s + l.total_minor, 0)).toBe(103000 + 50000);
    const inter = buildInvoiceLines(items, true, true, false, 4457, null);
    expect(inter.reduce((s, l) => s + l.igst_minor, 0)).toBe(4457);
    const none = buildInvoiceLines(items, false, false, true, null, null);
    expect(none.every((l) => l.rate_bp === 0 && l.taxable_minor === l.total_minor)).toBe(true);
  });
});
