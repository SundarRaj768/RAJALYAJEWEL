import { describe, expect, it } from 'vitest';
import { scrubUrl } from './monitoring';

describe('monitoring never sends secrets', () => {
  it('removes order and invoice links and query values', () => {
    const t = 'a'.repeat(48);
    expect(scrubUrl(`https://shop.example/#/order/${t}`)).toBe('https://shop.example/#/order/[link]');
    expect(scrubUrl(`https://shop.example/#/invoice/${t}`)).toBe('https://shop.example/#/invoice/[link]');
    expect(scrubUrl('https://shop.example/?skipintro&email=a@b.c#/account')).toBe('https://shop.example/#/account');
  });
});
