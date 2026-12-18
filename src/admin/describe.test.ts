import { describe, expect, it } from 'vitest';
import { tidy } from '../../worker/describe';
import { titleCase } from './readPhoto';

const CATS = ['necklaces', 'earrings', 'bangles', 'rings'];

describe('photo reading: what the AI suggests is cut down to safe, known values', () => {
  it('keeps a good suggestion', () => {
    const s = tidy({
      category: 'Necklaces', name: 'Lakshmi Temple Pearl Necklace', description: 'A temple necklace with a Lakshmi pendant. Pearl drops line the base.',
      design_style: 'temple', occasion: 'wedding', colours: ['gold', 'red'], stones: ['red stones', 'pearl drops'], finish: 'antique gold-tone', alt: 'Model wearing a temple necklace',
    }, CATS);
    expect(s).toMatchObject({ category: 'necklaces', name: 'Lakshmi Temple Pearl Necklace', design_style: 'temple', occasion: 'wedding', colour: 'gold, red', stone_type: 'red stones, pearl drops' });
    expect(s.description).toContain('Pearl drops');
  });

  it('drops claims a photo cannot support: purity, hallmark, real stones, weight, price', () => {
    const s = tidy({
      category: 'rings', name: '22K Gold Ruby Ring',
      description: 'An elegant ring with a red centre stone. Made in 22 carat hallmarked gold. Set with natural rubies. Weighs 4 grams.',
      stones: ['genuine ruby'], finish: 'pure gold',
    }, CATS);
    expect(s.name).toBe('');
    expect(s.description).toBe('An elegant ring with a red centre stone.');
    expect(s.stone_type).toBe('');
    expect(s.finish).toBe('');
  });

  it('ignores unknown categories, styles and occasions, and strips markup', () => {
    const s = tidy({ category: 'tiaras', design_style: 'gothic', occasion: 'funeral', name: '<b>Star</b> Pendant' }, CATS);
    expect(s).toMatchObject({ category: '', design_style: '', occasion: '', name: 'Star Pendant' });
  });

  it('survives a reply that is not an object', () => {
    expect(tidy('nonsense', CATS).category).toBe('');
    expect(tidy(null, CATS).name).toBe('');
  });
});


describe('values read from a photo', () => {
  it('start every word with a capital', () => {
    expect(titleCase('lakshmi temple pearl drop necklace')).toBe('Lakshmi Temple Pearl Drop Necklace');
    expect(titleCase('  antique  gold-tone ')).toBe('Antique Gold-Tone');
    expect(titleCase('RED KEMP stones')).toBe('Red Kemp Stones');
    expect(titleCase('white CZ and AD stones')).toBe('White CZ And AD Stones');
    expect(titleCase('')).toBe('');
  });
});
