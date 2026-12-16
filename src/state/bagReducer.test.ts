import { describe, expect, it } from 'vitest';
import { bagReducer, lookIdFor, sanitizeBag } from './bagReducer';

describe('shopping bag', () => {
  it('adds, merges duplicates and caps quantity', () => {
    let s = bagReducer([], { type: 'add', productId: 'rg-halo' });
    s = bagReducer(s, { type: 'add', productId: 'rg-halo', quantity: 3 });
    expect(s).toEqual([{ kind: 'item', productId: 'rg-halo', quantity: 4 }]);
    s = bagReducer(s, { type: 'setQty', key: 'rg-halo', quantity: 50 });
    expect(s[0].quantity).toBe(9);
  });

  it('adds a complete look once and counts repeats as quantity', () => {
    let s = bagReducer([], { type: 'addLook', name: 'Evening', productIds: ['nk-noor', 'er-mayil'] });
    s = bagReducer(s, { type: 'addLook', name: 'Again', productIds: ['er-mayil', 'nk-noor'] });
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ kind: 'look', id: lookIdFor(['nk-noor', 'er-mayil']), quantity: 2 });
    s = bagReducer(s, { type: 'remove', key: lookIdFor(['nk-noor', 'er-mayil']) });
    expect(s).toEqual([]);
  });

  it('reads Phase 1 lines and drops corrupt data', () => {
    const exists = (id: string) => ['rg-halo', 'nk-noor'].includes(id);
    const lines = sanitizeBag([{ productId: 'rg-halo', quantity: 2 }, { productId: 'gone', quantity: 1 }, { kind: 'look', productIds: ['nk-noor', 'x'], quantity: 1 }, 'junk', { productId: 'nk-noor', quantity: -3 }], exists);
    expect(lines).toEqual([
      { kind: 'item', productId: 'rg-halo', quantity: 2 },
      { kind: 'look', id: lookIdFor(['nk-noor']), name: 'My look', productIds: ['nk-noor'], quantity: 1 },
    ]);
    expect(sanitizeBag('nope', exists)).toEqual([]);
  });
});
