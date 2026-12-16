// Builds every image the site uses from the supplied look photographs
// (photos/p1.jpg … p9.jpg), plus the showroom room art, and writes the
// catalogue data. Run: npm run assets
//
// Product images are crops of real jewellery as photographed on the model.
// Nothing here draws, alters or composites jewellery.
import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import { categories, looks, products, metaFor } from './catalog.mjs';
import { wallSvg, floorSvg, cabinetSvg, pedestalSvg, foregroundSvg, counterSvg, sketchSvg, logoSvg } from './showroom-art.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const OUT = ROOT + 'public/images/';
const PHOTOS = ROOT + 'photos/';
for (const d of ['products', 'showroom', 'editorial', 'looks']) await mkdir(OUT + d, { recursive: true });

const svgWebp = (svg, file, { w, h, q = 80, alpha = false } = {}) => {
  let img = sharp(Buffer.from(svg), { density: 96 });
  if (w) img = img.resize(w, h ?? null, { fit: 'fill' });
  return img.webp({ quality: q, alphaQuality: alpha ? 90 : 100, effort: 4 }).toFile(OUT + file);
};

// ---------------------------------------------------------------------------
// Look photos
// ---------------------------------------------------------------------------
const meta = {};
for (const l of looks) {
  const src = PHOTOS + l.file + '.jpg';
  const m = await sharp(src).metadata();
  meta[l.id] = { src, w: m.width, h: m.height };
  await sharp(src).webp({ quality: 86, effort: 5 }).toFile(OUT + `looks/${l.id}.webp`);
  // tiny copy, scaled up and blurred by CSS-free upscaling for the stage backdrop
  await sharp(src).resize(36).blur(1.2).webp({ quality: 70 }).toFile(OUT + `looks/${l.id}-blur.webp`);
  // medium copy for small frames (showroom arch, detail view)
  await sharp(src).resize(720).webp({ quality: 80, effort: 5 }).toFile(OUT + `looks/${l.id}-md.webp`);
  // small preview for look pickers
  await sharp(src).resize(260).webp({ quality: 78 }).toFile(OUT + `looks/${l.id}-thumb.webp`);
}

/** Pixel rectangle around a [x0,y0,x1,y1] box with padding, a target aspect and a minimum height. */
function rect(lookId, box, { aspect = 1, pad = 1.45, minH = 300 } = {}) {
  const { w: W, h: H } = meta[lookId];
  const [x0, y0, x1, y1] = box;
  const cx = ((x0 + x1) / 2) * W, cy = ((y0 + y1) / 2) * H;
  let bw = (x1 - x0) * W * pad, bh = (y1 - y0) * H * pad;
  if (bw / bh < aspect) bw = bh * aspect; else bh = bw / aspect;
  if (bh < minH) { bh = minH; bw = bh * aspect; }
  const k = Math.min(1, W / bw, H / bh);
  bw *= k; bh *= k;
  const left = Math.round(Math.min(W - bw, Math.max(0, cx - bw / 2)));
  const top = Math.round(Math.min(H - bh, Math.max(0, cy - bh / 2)));
  return { left, top, width: Math.round(bw), height: Math.round(bh) };
}

async function crop(lookId, box, file, { aspect = 1, pad, minH, outW, q = 84 } = {}) {
  const r = rect(lookId, box, { aspect, pad, minH });
  const outH = Math.round(outW / aspect);
  let img = sharp(meta[lookId].src).extract(r).resize(outW, outH, { kernel: 'lanczos3' });
  if (outW > r.width * 1.2) img = img.sharpen({ sigma: 0.7 });
  await img.webp({ quality: q, effort: 5 }).toFile(OUT + file);
  return r;
}

/** A soft round "cameo" of the piece with transparent edges, for the showroom cabinets. */
async function cameo(lookId, box, file) {
  const r = rect(lookId, box, { aspect: 1, pad: 1.25, minH: 220 });
  const size = 260;
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs><radialGradient id="g"><stop offset="0.72" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="url(#g)"/></svg>`);
  const base = await sharp(meta[lookId].src).extract(r).resize(size, size, { kernel: 'lanczos3' }).ensureAlpha().toBuffer();
  await sharp(base).composite([{ input: mask, blend: 'dest-in' }]).webp({ quality: 84, alphaQuality: 90 }).toFile(OUT + file);
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------
const frac = ([x0, y0, x1, y1]) => ({ x: +x0.toFixed(4), y: +y0.toFixed(4), w: +(x1 - x0).toFixed(4), h: +(y1 - y0).toFixed(4) });
const data = [];
for (const [i, p] of products.entries()) {
  // sets are shown with the whole upper body; single pieces close up
  await crop(p.look, p.box, `products/${p.id}.webp`, { aspect: 1, pad: p.set ? 1.15 : 1.5, minH: p.set ? 360 : 300, outW: 720 });
  await crop(p.look, p.box, `products/${p.id}-sm.webp`, { aspect: 1, pad: p.set ? 1.15 : 1.5, minH: p.set ? 360 : 300, outW: 300, q: 80 });
  await crop(p.look, p.box, `products/${p.id}-detail.webp`, { aspect: 4 / 5, pad: 1.15, minH: 240, outW: 640 });
  await cameo(p.look, p.box, `products/${p.id}-cut.webp`);
  data.push({
    id: p.id,
    name: p.name,
    category: p.category,
    description: p.description,
    price: p.price,
    currency: 'INR',
    images: [`images/products/${p.id}.webp`, `images/products/${p.id}-detail.webp`],
    cutout: `images/products/${p.id}-cut.webp`,
    thumb: `images/products/${p.id}-sm.webp`,
    stock: p.stock,
    featured: p.featured,
    newArrival: p.isNew,
    modelImage: `images/looks/${p.look}.webp`,
    model3d: null,
    metal: p.colour.split(' · ')[0],
    stone: p.colour.split(' · ')[1] ?? '',
    ...metaFor(p, i),
    overlay: `images/looks/${p.look}.webp`,
    poses: [p.look],
    look: p.look,
    box: frac(p.box),
  });
}

// ---------------------------------------------------------------------------
// Look configuration: photo, pieces and hotspots (editable with ?placement)
// ---------------------------------------------------------------------------
const lookConfig = { version: 2, order: looks.map((l) => l.id), looks: {} };
for (const l of looks) {
  const here = products.filter((p) => p.look === l.id);
  const hasNecklace = here.some((p) => p.category === 'necklaces');
  lookConfig.looks[l.id] = {
    title: l.title,
    saree: l.saree,
    image: `images/looks/${l.id}.webp`,
    blur: `images/looks/${l.id}-blur.webp`,
    thumb: `images/looks/${l.id}-thumb.webp`,
    medium: `images/looks/${l.id}-md.webp`,
    width: meta[l.id].w,
    height: meta[l.id].h,
    fullLength: !!l.fullLength,
    face: l.face,
    pieces: here.map((p) => ({ productId: p.id, ...frac(p.box), hotspot: !p.set || !hasNecklace })),
  };
}
await writeFile(ROOT + 'src/placement/looks.json', JSON.stringify(lookConfig, null, 2) + '\n');
await writeFile(ROOT + 'src/data/products.json', JSON.stringify({ categories, products: data }, null, 2) + '\n');

// fallback shown when an image is missing
await svgWebp(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 120 120"><rect width="120" height="120" fill="#EFE4D3"/><g fill="none" stroke="#C5A059" stroke-width="1.6" stroke-linejoin="round" transform="translate(36 30) scale(.4)"><path d="M60 8 L104 40 L60 112 L16 40 Z"/><path d="M16 40 L104 40 M38 40 L60 8 L82 40 L60 112 L38 40"/></g><text x="60" y="100" text-anchor="middle" font-family="Georgia,serif" font-size="7" fill="#8C6A2E">Image coming soon</text></svg>`, 'fallback-product.webp', { q: 80 });

// ---------------------------------------------------------------------------
// Showroom room art (illustrated architecture; the jewellery in it is real)
// ---------------------------------------------------------------------------
await svgWebp(wallSvg(), 'showroom/wall.webp', { w: 2400, h: 1350, q: 78 });
await svgWebp(floorSvg(), 'showroom/floor.webp', { w: 2400, h: 1350, q: 78, alpha: true });
await svgWebp(foregroundSvg(), 'showroom/foreground.webp', { w: 2400, h: 1350, q: 80, alpha: true });
await svgWebp(cabinetSvg(), 'showroom/cabinet.webp', { q: 82, alpha: true });
await svgWebp(pedestalSvg(), 'showroom/pedestal.webp', { q: 82, alpha: true });
await svgWebp(counterSvg(), 'showroom/counter.webp', { q: 82, alpha: true });

// ---------------------------------------------------------------------------
// Editorial images: crops of the look photographs
// ---------------------------------------------------------------------------
const byId = Object.fromEntries(products.map((p) => [p.id, p]));
const ed = (id, file, aspect, pad, outW) => crop(byId[id].look, byId[id].box, `editorial/${file}.webp`, { aspect, pad, minH: 300, outW, q: 82 });
const covers = {
  necklaces: ['nk-kamala-pendant', 2.0], earrings: ['er-mayil-jhumka', 2.4], bangles: ['bg-navaratna', 2.6],
  rings: ['rg-sona-twin', 2.6], bracelets: ['bc-tara-tennis', 2.6], bridal: ['bd-maharani-emerald', 1.9], 'new-arrivals': ['nk-neela-sapphire', 2.0],
};
for (const [cat, [id, pad]] of Object.entries(covers)) await ed(id, `collection-${cat}`, 4 / 5, pad, 1000);
for (const p of products.filter((x) => x.featured)) await ed(p.id, `signature-${p.id}`, 16 / 11, 2.2, 1400);
await crop('emerald-bridal', [0.2, 0.02, 0.8, 0.62], 'editorial/bridal-hero.webp', { aspect: 4 / 5, pad: 1, minH: 400, outW: 1100, q: 82 });
await ed('nk-gajalakshmi', 'bridal-detail-a', 7 / 5, 1.8, 1200);
await ed('nk-lakshmi-emerald', 'bridal-detail-b', 7 / 5, 1.7, 1200);
await ed('nk-rani-kundan', 'story-gems', 7 / 5, 1.6, 1200);
await ed('nk-malli-ruby', 'story-finish', 21 / 9, 1.25, 1600);
await svgWebp(sketchSvg(1400, 1000), 'editorial/story-sketch.webp', { q: 80 });

await writeFile(ROOT + 'public/logo.svg', logoSvg());
await writeFile(ROOT + 'public/favicon.svg', logoSvg());
console.log(`Generated ${data.length} products from ${looks.length} look photos.`);
