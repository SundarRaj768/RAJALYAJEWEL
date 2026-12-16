import { describe, expect, it } from 'vitest';
import { getProduct, products } from '../data/catalog';
import { applySelection, lookProductIds, lookTotal, removeProduct, sanitizeLook, sanitizeSavedLooks } from './lookEngine';
import type { Product } from '../types';

const p = (id: string) => getProduct(id) as Product;
const price = (id: string) => getProduct(id)?.price;

describe('jewellery selection engine', () => {
  it('keeps earlier pieces when new categories are added', () => {
    let look = applySelection({}, p('nk-tara-riviera'));
    look = applySelection(look, p('er-mayil-jhumka'));
    look = applySelection(look, p('bg-navaratna'));
    look = applySelection(look, p('bc-tara-tennis'));
    look = applySelection(look, p('rg-navaratna'));
    expect(look).toEqual({ necklace: 'nk-tara-riviera', earrings: 'er-mayil-jhumka', bangleLeft: 'bg-navaratna', bracelet: 'bc-tara-tennis', ring: 'rg-navaratna' });
  });

  it('replaces a piece in the same slot only', () => {
    const look = applySelection({ necklace: 'nk-tara-riviera', earrings: 'er-mayil-jhumka' }, p('nk-rani-kundan'));
    expect(look).toEqual({ necklace: 'nk-rani-kundan', earrings: 'er-mayil-jhumka' });
  });

  it('puts bangles on the left wrist first, then the right, or where asked', () => {
    let look = applySelection({}, p('bg-navaratna'));
    expect(look.bangleLeft).toBe('bg-navaratna');
    look = applySelection(look, p('bg-kanaka-stack'));
    expect(look).toMatchObject({ bangleLeft: 'bg-navaratna', bangleRight: 'bg-kanaka-stack' });
    look = applySelection(look, p('bg-maharani'), 'both');
    expect(look).toMatchObject({ bangleLeft: 'bg-maharani', bangleRight: 'bg-maharani' });
  });

  it('never leaves half a bridal set on the model', () => {
    let look = applySelection({ ring: 'rg-tara-solitaire' }, p('bd-gajalakshmi'));
    expect(look).toEqual({ ring: 'rg-tara-solitaire', necklace: 'bd-gajalakshmi', earrings: 'bd-gajalakshmi' });
    look = applySelection(look, p('er-tara-drops'));
    expect(look).toEqual({ ring: 'rg-tara-solitaire', earrings: 'er-tara-drops' });
  });

  it('removes a piece from every slot it fills and totals unique pieces', () => {
    const look = { necklace: 'bd-maharani-emerald', earrings: 'bd-maharani-emerald', ring: 'rg-sona-twin' } as const;
    expect(lookProductIds(look)).toEqual(['bd-maharani-emerald', 'rg-sona-twin']);
    expect(lookTotal(look, price)).toBe(685000 + 21500);
    expect(removeProduct(look, 'bd-maharani-emerald')).toEqual({ ring: 'rg-sona-twin' });
  });

  it('cleans stored looks', () => {
    const exists = (id: string) => products.some((x) => x.id === id);
    expect(sanitizeLook({ necklace: 'nk-rani-kundan', foo: 'x', ring: 'missing' }, exists)).toEqual({ necklace: 'nk-rani-kundan' });
    expect(sanitizeLook('garbage', exists)).toEqual({});
    const saved = sanitizeSavedLooks([{ id: 'a', name: ' Evening ', look: { ring: 'rg-sona-twin' } }, { id: 'b', look: { ring: 'nope' } }, null, 5], exists);
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe('Evening');
  });
});
