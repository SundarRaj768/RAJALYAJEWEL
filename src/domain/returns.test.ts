import { describe, expect, it } from 'vitest';
import { DEFAULT_RETURN_SETTINGS, refundable, validateReturnRequest, validateReturnSettings } from './returns';

describe('returns', () => {
  it('cannot be switched on without the owner choosing a period', () => {
    expect(validateReturnSettings(DEFAULT_RETURN_SETTINGS)).toEqual({});
    expect(validateReturnSettings({ ...DEFAULT_RETURN_SETTINGS, returns_enabled: true }).window_days).toBeTruthy();
    expect(validateReturnSettings({ returns_enabled: true, window_days: 7, policy_text: '' })).toEqual({});
    expect(validateReturnSettings({ returns_enabled: true, window_days: 90, policy_text: '' }).window_days).toBeTruthy();
  });
  it('checks the pieces and the reason', () => {
    const bought = [{ id: 'a', quantity: 2 }];
    expect(validateReturnRequest({ items: [{ item_id: 'a', quantity: 2 }], reason: 'damaged', details: '' }, bought)).toEqual({});
    expect(validateReturnRequest({ items: [{ item_id: 'a', quantity: 3 }], reason: 'damaged', details: '' }, bought).items).toBeTruthy();
    expect(validateReturnRequest({ items: [], reason: 'damaged', details: '' }, bought).items).toBeTruthy();
    expect(validateReturnRequest({ items: [{ item_id: 'a', quantity: 1 }], reason: 'other', details: '' }, bought).details).toBeTruthy();
  });
  it('refunds at most what was paid for the returned pieces', () => {
    expect(refundable([{ item_id: 'a', name: '', quantity: 1 }], [{ id: 'a', quantity: 2, line_total_minor: 10001, discount_minor: 1 }])).toBe(5000);
  });
});
