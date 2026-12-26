import { describe, expect, it } from 'vitest';
import { isAppleMobile, upiAppLinks, upiLink } from './orders';

describe('UPI pay links', () => {
  const link = upiLink({ upi_id: 'shop@okhdfcbank', payee_name: 'Rajalya Jewel' }, 34900, 'ORD-2026-000002');

  it('fills the amount and order number', () => {
    expect(link.startsWith('upi://pay?')).toBe(true);
    const q = new URLSearchParams(link.split('?')[1]);
    expect(q.get('pa')).toBe('shop@okhdfcbank');
    expect(q.get('am')).toBe('349.00');
    expect(q.get('tn')).toBe('Order ORD-2026-000002');
  });

  it('opens the same payment in Google Pay, PhonePe or Paytm', () => {
    const apps = upiAppLinks(link);
    expect(apps.map((a) => a.app)).toEqual(['Google Pay', 'PhonePe', 'Paytm']);
    for (const a of apps) expect(a.href.split('?')[1]).toBe(link.split('?')[1]);
    expect(apps[0].href.startsWith('gpay://upi/pay?')).toBe(true);
    expect(apps[1].href.startsWith('phonepe://pay?')).toBe(true);
    expect(apps[2].href.startsWith('paytmmp://pay?')).toBe(true);
  });

  it('knows an iPhone or iPad from an Android phone', () => {
    expect(isAppleMobile('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)', 5)).toBe(true);
    expect(isAppleMobile('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true); // iPad
    expect(isAppleMobile('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false); // a Mac
    expect(isAppleMobile('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 5)).toBe(false);
  });
});

describe('payment note', () => {
  it('uses %20 for spaces so apps do not show a plus sign', () => {
    const l = upiLink({ upi_id: 'a@b', payee_name: 'Ms Kousalya M' }, 54900, 'ORD-2026-000004');
    expect(l).toContain('tn=Order%20ORD-2026-000004');
    expect(l).toContain('pn=Ms%20Kousalya%20M');
    expect(l).not.toContain('+');
  });
});
