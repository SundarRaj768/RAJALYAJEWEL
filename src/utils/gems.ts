/**
 * The gem colours, for giving each category, menu item or tile its own colour. `c` is the bright
 * colour (borders, glows, tints); `deep` is dark enough for white text on top of it.
 */
export const GEMS = [
  { c: '#d61f69', deep: '#ad1452' }, // ruby
  { c: '#3557d6', deep: '#2a45b5' }, // sapphire
  { c: '#0f9a68', deep: '#0b7650' }, // emerald
  { c: '#8a3fe0', deep: '#6c2bc0' }, // amethyst
  { c: '#f2a10c', deep: '#9c5a00' }, // saffron
  { c: '#0e9fb3', deep: '#08707f' }, // teal
  { c: '#f0603d', deep: '#b8391b' }, // coral
  { c: '#f0569a', deep: '#b42b68' }, // rose
] as const;
export const gem = (i: number) => GEMS[((i % GEMS.length) + GEMS.length) % GEMS.length];
/** A stable colour for a name (the same category always gets the same colour). */
export const gemFor = (key: string) => gem([...key].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7));

/** A gradient dark enough for white text all the way across. */
export const gemFill = (g: { c: string; deep: string }) => `linear-gradient(120deg, ${g.deep}, color-mix(in srgb, ${g.c} 55%, ${g.deep}))`;
