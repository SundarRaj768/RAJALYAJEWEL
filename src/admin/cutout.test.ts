import { describe, expect, it, beforeAll } from 'vitest';
import sharp from 'sharp';
import { existsSync } from 'node:fs';

beforeAll(() => {
  // the browser's ImageData, for tests
  (globalThis as { ImageData?: unknown }).ImageData ??= class {
    data: Uint8ClampedArray; width: number; height: number;
    constructor(data: Uint8ClampedArray, width: number, height: number) { this.data = data; this.width = width; this.height = height; }
  };
});

async function pixels(buf: Buffer | string) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return new ImageData(new Uint8ClampedArray(data), info.width, info.height);
}
/** a test photo: a gold ring of pearls-and-chain on a plain cream background */
async function necklaceOnCream() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#f7efe9"/>
    <path d="M40 10 Q150 250 260 10" stroke="#c8962e" stroke-width="10" fill="none"/>
    <circle cx="150" cy="200" r="30" fill="#b07d22"/><circle cx="150" cy="245" r="9" fill="#eae3da" stroke="#9c8f80" stroke-width="2"/></svg>`;
  return pixels(Buffer.from(svg));
}

describe('try-on cut-out from a product photo', async () => {
  const { removePlainBackground, autoFit, oneEarring, slotFor, taperNecklace, isOldAuto, AUTO_NOTE } = await import('./cutout');

  it('removes a plain background and keeps the piece, pearl included', async () => {
    const out = removePlainBackground(await necklaceOnCream());
    expect('error' in out).toBe(false);
    const { data } = out as { data: ImageData };
    expect(data.width).toBeLessThan(260); // cropped to the piece
    const a = (x: number, y: number) => data.data[(y * data.width + x) * 4 + 3];
    expect(a(0, data.height - 1)).toBe(0); // a corner is see-through
    // the pearl (bottom centre) is kept
    const px = Math.round(data.width / 2);
    expect(a(px, data.height - 6)).toBeGreaterThan(200);
  });

  it('refuses a busy background instead of cutting it badly', async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><defs><linearGradient id="g"><stop offset="0" stop-color="#103"/><stop offset="1" stop-color="#fd4"/></linearGradient></defs><rect width="200" height="200" fill="url(#g)"/></svg>`;
    const out = removePlainBackground(await pixels(Buffer.from(svg)));
    expect('error' in out && out.error).toMatch(/not plain/);
  });

  it('fits a necklace by its chain ends and keeps an earring short', async () => {
    const { data } = removePlainBackground(await necklaceOnCream()) as { data: ImageData };
    const fit = autoFit('necklace', data);
    expect(fit.scale).toBeGreaterThan(0.75);
    expect(fit.scale).toBeLessThan(1.1);
    expect(fit.dy).toBeCloseTo(-0.22);
    const long = new ImageData(new Uint8ClampedArray(10 * 40 * 4).fill(255), 10, 40);
    expect(autoFit('earrings', long).scale * 4).toBeLessThanOrEqual(0.46);
  });

  it('keeps one earring of a pair', async () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#fff"/><circle cx="50" cy="50" r="30" fill="#c8962e"/><circle cx="150" cy="50" r="30" fill="#c8962e"/></svg>`;
    const { data } = removePlainBackground(await pixels(Buffer.from(svg))) as { data: ImageData };
    expect(oneEarring(data).width).toBeLessThan(data.width / 2 + 5);
  });

  it('knows where each kind is worn', () => {
    expect(slotFor('chains')).toBe('necklace');
    expect(slotFor('bangles')).toBe('bangles');
    expect(slotFor('anklets')).toBeNull();
  });

  it.runIf(existsSync('/tmp/cut/neck.png'))('cuts the owner\'s own necklace photo cleanly', async () => {
    const out = removePlainBackground(await pixels('/tmp/cut/neck.png'));
    expect('error' in out).toBe(false);
    const { data } = out as { data: ImageData };
    await sharp(Buffer.from(data.data), { raw: { width: data.width, height: data.height, channels: 4 } }).png().toFile('/tmp/cut/neck-cut.png');
    console.log('fit', JSON.stringify(autoFit('necklace', data)), data.width, data.height);
  });
  it('draws a flat necklace\'s chain ends in toward the neck and leaves the pendant as it is', () => {
    const w = 100, h = 100, d = new Uint8ClampedArray(w * h * 4);
    const dot = (x: number, y: number) => { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 200; d[i + 3] = 255; };
    for (let y = 0; y < 4; y++) { dot(2, y); dot(97, y); }   // chain ends at the top corners
    for (let x = 40; x < 60; x++) dot(x, 95);                 // pendant at the bottom
    const out = taperNecklace(new ImageData(d, w, h), 0.6);
    const solid = (y: number) => [...Array(w).keys()].filter((x) => out.data[(y * w + x) * 4 + 3] > 100);
    const top = solid(0);
    expect(Math.min(...top)).toBeGreaterThan(15);
    expect(Math.max(...top)).toBeLessThan(85);
    expect(solid(95)).toEqual([...Array(20).keys()].map((k) => k + 40));
    expect(isOldAuto('Made automatically from the product photo. Adjust it here if needed.')).toBe(true);
    expect(isOldAuto(AUTO_NOTE)).toBe(false);
    expect(isOldAuto('placed by hand')).toBe(false);
  });
});
