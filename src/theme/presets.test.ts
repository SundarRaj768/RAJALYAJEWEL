import { describe, expect, it } from 'vitest';
import { contrast, PRESETS, resolveTheme, sanitizeTheme } from './presets';
import type { PresetId } from './presets';

describe('themes', () => {
  const ids = Object.keys(PRESETS) as PresetId[];
  it.each(ids)('%s keeps text readable (WCAG AA)', (id) => {
    const t = resolveTheme({ preset: id });
    expect(contrast(t.onNight, t.night)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.ink, t.day)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.goldLight, t.night)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.goldDark, t.day)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.ink, t.gold)).toBeGreaterThanOrEqual(4.5);
  });
  it('owner colours are adjusted until text on them is readable', () => {
    for (const accent of ['#ffd1dc', '#ff69b4', '#202020', '#00ff99']) {
      const t = resolveTheme({ preset: 'blush-pearl', accent, tint: '#ff99bb' });
      expect(contrast(t.goldLight, t.night)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.ink, t.gold)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('rejects anything that is not a known preset or a hex colour', () => {
    expect(sanitizeTheme({ preset: 'x', accent: 'red; background:url(evil)', tint: '#12345' })).toEqual({ preset: 'blush-pearl' });
    expect(sanitizeTheme({ preset: 'noir-gold', accent: '#C5A059' })).toEqual({ preset: 'noir-gold', accent: '#C5A059' });
  });
});
