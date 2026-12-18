import { describe, expect, it, vi } from 'vitest';
import { alertParams, clean, processWa, templateBody } from '../../supabase/functions/wa-send/core';
import type { WaOrder } from '../../supabase/functions/wa-send/core';

const order: WaOrder = { order_number: 'ORD-2026-0007', contact_name: 'Asha\nK', total_minor: 125050, payment_method: 'upi_manual', payment_reference: 'UTR12345678' };

describe('WhatsApp alerts to the owner', () => {
  it('say what happened, which order, who and how much', () => {
    expect(alertParams('new_order', order)).toEqual(['a new order was placed, paying by UPI', 'ORD-2026-0007', 'Asha K', '₹1,250.5']);
    expect(alertParams('payment_sent', order)[0]).toBe('the customer sent UPI payment details (UTR UTR12345678), please check your account');
    expect(alertParams('test', null)).toEqual(['this is a test message, WhatsApp alerts are working', 'TEST', '-', '-']);
  });

  it('keep template values within Meta\'s rules', () => {
    expect(clean('a\n\tb    c')).toBe('a b c');
    expect(clean('   ')).toBe('-');
    expect(clean('x'.repeat(500))).toHaveLength(120);
  });

  it('build a utility template message to the owner only', () => {
    expect(templateBody('919876543210', 'order_alert', 'en', ['a', 'b', 'c', 'd'])).toEqual({
      messaging_product: 'whatsapp', to: '919876543210', type: 'template',
      template: { name: 'order_alert', language: { code: 'en' }, components: [{ type: 'body', parameters: ['a', 'b', 'c', 'd'].map((text) => ({ type: 'text', text })) }] },
    });
  });

  it('sends each queued alert once, drops alerts for orders that are gone, and keeps failures for a retry', async () => {
    const send = vi.fn(async (p: string[]) => { if (p[1] === 'ORD-FAIL') throw new Error('WhatsApp 400 (132001): template not found'); });
    const done = vi.fn(async () => {}), failed = vi.fn(async () => {});
    const orders: Record<string, WaOrder> = { a: order, b: { ...order, order_number: 'ORD-FAIL' } };
    const r = await processWa({
      pending: async () => [
        { id: 1, kind: 'new_order', order_id: 'a', attempts: 0 },
        { id: 2, kind: 'payment_sent', order_id: 'gone', attempts: 0 },
        { id: 3, kind: 'new_order', order_id: 'b', attempts: 0 },
        { id: 4, kind: 'test', order_id: null, attempts: 0 },
      ],
      order: async (id) => orders[id] ?? null,
      send, done, failed,
    });
    expect(r).toEqual({ sent: 2, failed: 1 });
    expect(send).toHaveBeenCalledTimes(3);
    expect(done.mock.calls).toEqual([[[1]], [[2]], [[4]]]);
    expect(failed).toHaveBeenCalledWith([3], 'WhatsApp 400 (132001): template not found');
  });
});
