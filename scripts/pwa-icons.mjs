// Makes the app icons from the RJ monogram (public/favicon.svg): 192 and 512 px, and a maskable 512 px with a
// full-bleed background so Android can crop it to any shape. Run once after changing the logo.
import sharp from 'sharp';
import { readFileSync } from 'node:fs';

const svg = readFileSync('public/favicon.svg');
await sharp(svg, { density: 600 }).resize(192, 192).png().toFile('public/icons/icon-192.png');
await sharp(svg, { density: 600 }).resize(512, 512).png().toFile('public/icons/icon-512.png');
const inner = await sharp(svg, { density: 600 }).resize(400, 400).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#123D32' } })
  .composite([{ input: inner, left: 56, top: 56 }]).png().toFile('public/icons/maskable-512.png');
console.log('icons written');
