// Original layered showroom artwork (SVG strings) in a 1600 x 900 stage.
// Each layer is rendered to a WebP so the app can move layers at
// different depths (2.5D parallax and camera moves).

import { defs, jewel } from './jewel-art.mjs';

export const STAGE = { w: 1600, h: 900 };
export const ARCHES = [
  { id: 'L2', cx: 180, r: 115, spring: 270 },
  { id: 'L1', cx: 480, r: 115, spring: 270 },
  { id: 'C', cx: 800, r: 155, spring: 290 },
  { id: 'R1', cx: 1120, r: 115, spring: 270 },
  { id: 'R2', cx: 1420, r: 115, spring: 270 },
];
const FLOOR_Y = 610;

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const archPath = (cx, r, spring, bottom, inset = 0) => {
  const R = r - inset;
  return `M${cx - R} ${bottom} L${cx - R} ${spring} A${R} ${R} 0 0 1 ${cx + R} ${spring} L${cx + R} ${bottom} Z`;
};

export function wallSvg() {
  const r = rng(7);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><defs>
  <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9D8C2"/><stop offset=".55" stop-color="#DCC3A6"/><stop offset="1" stop-color="#C9AD8C"/></linearGradient>
  <radialGradient id="glow" cx=".5" cy=".2" r=".55"><stop offset="0" stop-color="#FFF6E6" stop-opacity=".75"/><stop offset="1" stop-color="#FFF6E6" stop-opacity="0"/></radialGradient>
  <linearGradient id="recess" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A88B6B"/><stop offset="1" stop-color="#7C6249"/></linearGradient>
  <radialGradient id="velvet" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="#1D5546"/><stop offset=".7" stop-color="#123D32"/><stop offset="1" stop-color="#0A241D"/></radialGradient>
  <linearGradient id="ivory" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#E6D9C6"/><stop offset=".5" stop-color="#F7F0E5"/><stop offset="1" stop-color="#DCCDB7"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7A5A24"/><stop offset=".35" stop-color="#F2D58B"/><stop offset=".6" stop-color="#C5A059"/><stop offset="1" stop-color="#7A5A24"/></linearGradient>
  <radialGradient id="spot" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#FFF3DC" stop-opacity=".55"/><stop offset="1" stop-color="#FFF3DC" stop-opacity="0"/></radialGradient>
  </defs>`;
  s += `<rect width="1600" height="900" fill="url(#wall)"/>`;
  // subtle plaster texture
  for (let i = 0; i < 160; i++) {
    s += `<circle cx="${(r() * 1600).toFixed(0)}" cy="${(r() * 620).toFixed(0)}" r="${(r() * 40 + 10).toFixed(0)}" fill="#fff" opacity="${(r() * 0.035).toFixed(3)}"/>`;
  }
  s += `<rect width="1600" height="900" fill="url(#glow)"/>`;
  // cornice
  s += `<rect x="0" y="0" width="1600" height="70" fill="#F1E6D6"/><rect x="0" y="62" width="1600" height="6" fill="url(#gold)" opacity=".75"/>`;
  s += `<rect x="0" y="70" width="1600" height="14" fill="#E2D2BC"/><rect x="0" y="84" width="1600" height="3" fill="#B99B78" opacity=".6"/>`;
  for (let x = 10; x < 1600; x += 28) s += `<rect x="${x}" y="40" width="14" height="16" rx="2" fill="#E2D2BC"/>`;
  // arches
  for (const a of ARCHES) {
    const bottom = FLOOR_Y;
    s += `<path d="${archPath(a.cx, a.r + 26, a.spring, bottom)}" fill="url(#ivory)"/>`;
    s += `<path d="${archPath(a.cx, a.r + 26, a.spring, bottom, 8)}" fill="none" stroke="url(#gold)" stroke-width="3" opacity=".85"/>`;
    s += `<path d="${archPath(a.cx, a.r, a.spring, bottom)}" fill="${a.id === 'C' ? 'url(#velvet)' : 'url(#recess)'}"/>`;
    if (a.id !== 'C') {
      s += `<path d="${archPath(a.cx, a.r, a.spring, bottom, 10)}" fill="#8E7356" opacity=".5"/>`;
    } else {
      // velvet folds
      for (let i = -4; i <= 4; i++) s += `<path d="M${a.cx + i * 30} ${a.spring - a.r + 30} Q${a.cx + i * 34} ${a.spring + 120} ${a.cx + i * 31} ${bottom}" stroke="#062019" stroke-opacity=".35" stroke-width="10" fill="none"/>`;
    }
    s += `<path d="${archPath(a.cx, a.r, a.spring, bottom)}" fill="url(#spot)"/>`;
    // keystone
    const ky = a.spring - a.r - 26;
    s += `<path d="M${a.cx - 16} ${ky - 4} L${a.cx + 16} ${ky - 4} L${a.cx + 11} ${ky + 34} L${a.cx - 11} ${ky + 34} Z" fill="#F7F0E5" stroke="url(#gold)" stroke-width="2"/>`;
  }
  // pilasters between arches
  const pil = [30, 330, 630, 970, 1270, 1570];
  for (const x of pil) {
    s += `<rect x="${x - 18}" y="96" width="36" height="${FLOOR_Y - 96}" fill="url(#ivory)"/>`;
    for (let k = -10; k <= 10; k += 7) s += `<line x1="${x + k}" y1="130" x2="${x + k}" y2="${FLOOR_Y - 30}" stroke="#C9B79E" stroke-width="1.5"/>`;
    s += `<rect x="${x - 26}" y="96" width="52" height="22" fill="#F7F0E5" stroke="url(#gold)" stroke-width="2"/>`;
    s += `<rect x="${x - 24}" y="${FLOOR_Y - 26}" width="48" height="26" fill="#EADFCF"/>`;
  }
  // baseboard
  s += `<rect x="0" y="${FLOOR_Y - 8}" width="1600" height="12" fill="#B99B78"/><rect x="0" y="${FLOOR_Y - 10}" width="1600" height="3" fill="url(#gold)" opacity=".8"/>`;
  // wall sconces above the side arches
  for (const a of ARCHES) if (a.id !== 'C') s += sconce(a.cx, a.spring - a.r - 58);
  s += `</svg>`;
  return s;
}

function sconce(cx, y) {
  return `<g><ellipse cx="${cx}" cy="${y + 10}" rx="60" ry="28" fill="#FFF4DC" opacity=".35"/><path d="M${cx - 12} ${y} L${cx + 12} ${y} L${cx + 7} ${y + 16} L${cx - 7} ${y + 16} Z" fill="url(#gold)"/><rect x="${cx - 2}" y="${y + 16}" width="4" height="10" fill="url(#gold)"/></g>`;
}

export function chandelier(cx, y0) {
  let s = `<g opacity=".95"><line x1="${cx}" y1="${y0}" x2="${cx}" y2="${y0 + 70}" stroke="url(#gold)" stroke-width="3"/>`;
  s += `<ellipse cx="${cx}" cy="${y0 + 92}" rx="70" ry="16" fill="none" stroke="url(#gold)" stroke-width="4"/>`;
  s += `<ellipse cx="${cx}" cy="${y0 + 116}" rx="44" ry="10" fill="none" stroke="url(#gold)" stroke-width="3"/>`;
  s += `<path d="M${cx - 70} ${y0 + 92} Q${cx} ${y0 + 40} ${cx + 70} ${y0 + 92}" fill="none" stroke="url(#gold)" stroke-width="2"/>`;
  for (let i = 0; i < 13; i++) {
    const a = Math.PI * (i / 12);
    const x = cx - 70 * Math.cos(a), y = y0 + 92 + 16 * Math.sin(a);
    const len = 22 + (i % 3) * 8;
    s += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + len}" stroke="#E8DCC6" stroke-width="1"/><path d="M${x} ${y + len} l4 7 l-4 7 l-4 -7z" fill="#FFFFFF" opacity=".9"/>`;
  }
  for (let i = 0; i < 7; i++) {
    const x = cx - 44 + i * (88 / 6);
    s += `<line x1="${x}" y1="${y0 + 120}" x2="${x}" y2="${y0 + 150 + (i % 2) * 10}" stroke="#E8DCC6" stroke-width="1"/><path d="M${x} ${y0 + 150 + (i % 2) * 10} l5 9 l-5 9 l-5 -9z" fill="#FFFFFF" opacity=".95"/>`;
  }
  s += `<ellipse cx="${cx}" cy="${y0 + 120}" rx="160" ry="70" fill="#FFF5DF" opacity=".18"/></g>`;
  return s;
}

export function floorSvg() {
  const r = rng(11);
  const vx = 800, vy = 330;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><defs>
  <linearGradient id="marble" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E8DDCC"/><stop offset=".35" stop-color="#F6F0E6"/><stop offset="1" stop-color="#EFE6D8"/></linearGradient>
  <linearGradient id="runner" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0E3229"/><stop offset="1" stop-color="#18493C"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7A5A24"/><stop offset=".5" stop-color="#E9C982"/><stop offset="1" stop-color="#7A5A24"/></linearGradient>
  <linearGradient id="refl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8E7356" stop-opacity=".28"/><stop offset="1" stop-color="#8E7356" stop-opacity="0"/></linearGradient>
  <clipPath id="fl"><rect x="0" y="${FLOOR_Y}" width="1600" height="${900 - FLOOR_Y}"/></clipPath></defs>`;
  s += `<g clip-path="url(#fl)"><rect x="0" y="${FLOOR_Y}" width="1600" height="${900 - FLOOR_Y}" fill="url(#marble)"/>`;
  // reflections of arches
  for (const a of ARCHES) s += `<rect x="${a.cx - a.r}" y="${FLOOR_Y}" width="${a.r * 2}" height="90" fill="url(#refl)"/>`;
  // marble veins
  for (let i = 0; i < 26; i++) {
    const x0 = r() * 1700 - 50, y0 = FLOOR_Y + r() * 300;
    const x1 = x0 + (r() - 0.5) * 500, y1 = y0 + (r() - 0.3) * 120;
    s += `<path d="M${x0.toFixed(0)} ${y0.toFixed(0)} Q${((x0 + x1) / 2 + (r() - 0.5) * 120).toFixed(0)} ${((y0 + y1) / 2 + (r() - 0.5) * 60).toFixed(0)} ${x1.toFixed(0)} ${y1.toFixed(0)}" stroke="${r() > 0.75 ? '#C9A86A' : '#B8AC9A'}" stroke-opacity="${(0.15 + r() * 0.25).toFixed(2)}" stroke-width="${(0.6 + r() * 1.6).toFixed(1)}" fill="none"/>`;
  }
  // perspective tile seams
  for (let k = -14; k <= 14; k++) {
    const bx = vx + k * 120;
    const t = (FLOOR_Y - vy) / (900 - vy);
    const x0 = vx + (bx - vx) * t;
    s += `<line x1="${x0.toFixed(1)}" y1="${FLOOR_Y}" x2="${bx}" y2="900" stroke="#CDBFA9" stroke-width="1.2" opacity=".7"/>`;
  }
  for (const y of [628, 652, 684, 726, 782, 856]) s += `<line x1="0" y1="${y}" x2="1600" y2="${y}" stroke="#CDBFA9" stroke-width="1.2" opacity=".7"/>`;
  // emerald runner toward the centre arch
  s += `<path d="M708 ${FLOOR_Y} L892 ${FLOOR_Y} L1060 900 L540 900 Z" fill="url(#runner)"/>`;
  s += `<path d="M720 ${FLOOR_Y} L556 900 M880 ${FLOOR_Y} L1044 900" stroke="url(#gold)" stroke-width="3" opacity=".9"/>`;
  s += `<rect x="0" y="${FLOOR_Y}" width="1600" height="40" fill="#5b4633" opacity=".08"/></g></svg>`;
  return s;
}

// Glass vitrine with velvet back; jewellery is placed on top in the DOM.
export function cabinetSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="720" viewBox="0 0 180 360"><defs>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7A5A24"/><stop offset=".4" stop-color="#F2D58B"/><stop offset=".7" stop-color="#C5A059"/><stop offset="1" stop-color="#7A5A24"/></linearGradient>
  <linearGradient id="wood" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1A140F"/><stop offset=".5" stop-color="#3B2D21"/><stop offset="1" stop-color="#1A140F"/></linearGradient>
  <radialGradient id="vel" cx=".5" cy=".3" r=".9"><stop offset="0" stop-color="#1E5746"/><stop offset="1" stop-color="#0B2A22"/></radialGradient>
  <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".3" stop-color="#fff" stop-opacity=".04"/><stop offset=".55" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity=".02"/></linearGradient>
  <linearGradient id="lamp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF3D6" stop-opacity=".55"/><stop offset="1" stop-color="#FFF3D6" stop-opacity="0"/></linearGradient></defs>
  <rect x="6" y="6" width="168" height="246" rx="4" fill="url(#vel)"/>
  <rect x="6" y="6" width="168" height="120" fill="url(#lamp)"/>
  <rect x="14" y="92" width="152" height="6" fill="url(#gold)"/><rect x="14" y="98" width="152" height="4" fill="#000" opacity=".25"/>
  <rect x="14" y="176" width="152" height="6" fill="url(#gold)"/><rect x="14" y="182" width="152" height="4" fill="#000" opacity=".25"/>
  <rect x="6" y="6" width="168" height="246" rx="4" fill="url(#glass)"/>
  <path d="M30 10 L70 10 L20 248 L6 248 L6 60 Z" fill="#fff" opacity=".07"/>
  <rect x="6" y="6" width="168" height="246" rx="4" fill="none" stroke="url(#gold)" stroke-width="5"/>
  <rect x="0" y="252" width="180" height="108" rx="3" fill="url(#wood)"/>
  <rect x="0" y="252" width="180" height="7" fill="url(#gold)"/>
  <rect x="18" y="274" width="144" height="64" rx="3" fill="none" stroke="url(#gold)" stroke-width="1.5" opacity=".7"/>
  <circle cx="90" cy="306" r="5" fill="url(#gold)"/>
  <rect x="2" y="352" width="176" height="8" fill="url(#gold)" opacity=".8"/></svg>`;
}

export function pedestalSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="440" viewBox="0 0 160 220"><defs>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7A5A24"/><stop offset=".45" stop-color="#F2D58B"/><stop offset="1" stop-color="#7A5A24"/></linearGradient>
  <linearGradient id="mar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#D9CCB8"/><stop offset=".45" stop-color="#FBF6EE"/><stop offset="1" stop-color="#CDBFA9"/></linearGradient>
  <radialGradient id="vel" cx=".45" cy=".3" r=".8"><stop offset="0" stop-color="#22604E"/><stop offset="1" stop-color="#0B2A22"/></radialGradient></defs>
  <ellipse cx="80" cy="212" rx="62" ry="8" fill="#3b2a18" opacity=".25"/>
  <rect x="34" y="70" width="92" height="138" fill="url(#mar)"/>
  <path d="M60 90 Q70 130 56 200 M98 80 Q104 140 92 204" stroke="#B8AC9A" stroke-opacity=".4" fill="none"/>
  <rect x="28" y="198" width="104" height="12" fill="url(#gold)"/>
  <rect x="24" y="58" width="112" height="14" fill="url(#gold)"/>
  <ellipse cx="80" cy="56" rx="62" ry="16" fill="url(#vel)"/>
  <path d="M18 56 Q80 30 142 56 Q80 72 18 56Z" fill="url(#vel)"/></svg>`;
}

// Glass jewellery counter placed in front of the model in the centre arch.
// 360 x 185 units; bridal pieces are placed on the velvet in the DOM.
export function counterSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="370" viewBox="0 0 360 185"><defs>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7A5A24"/><stop offset=".4" stop-color="#F2D58B"/><stop offset=".7" stop-color="#C5A059"/><stop offset="1" stop-color="#7A5A24"/></linearGradient>
  <linearGradient id="wood" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#17110C"/><stop offset=".5" stop-color="#3B2D21"/><stop offset="1" stop-color="#17110C"/></linearGradient>
  <linearGradient id="vel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B2A22"/><stop offset="1" stop-color="#1E5746"/></linearGradient>
  <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".35" stop-color="#fff" stop-opacity=".05"/><stop offset=".6" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#fff" stop-opacity=".03"/></linearGradient>
  <linearGradient id="lamp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF3D6" stop-opacity=".5"/><stop offset="1" stop-color="#FFF3D6" stop-opacity="0"/></linearGradient></defs>
  <ellipse cx="180" cy="182" rx="176" ry="6" fill="#2a1d10" opacity=".35"/>
  <path d="M22 6 L338 6 L352 78 L8 78 Z" fill="url(#vel)"/>
  <path d="M22 6 L338 6 L344 34 L16 34 Z" fill="url(#lamp)"/>
  <path d="M22 6 L338 6 L352 78 L8 78 Z" fill="url(#glass)"/>
  <path d="M60 8 L110 8 L70 76 L24 76 Z" fill="#fff" opacity=".08"/>
  <path d="M22 6 L338 6 L352 78 L8 78 Z" fill="none" stroke="url(#gold)" stroke-width="3"/>
  <rect x="2" y="78" width="356" height="102" rx="3" fill="url(#wood)"/>
  <rect x="2" y="78" width="356" height="6" fill="url(#gold)"/>
  <rect x="20" y="98" width="98" height="64" rx="3" fill="none" stroke="url(#gold)" stroke-width="1.4" opacity=".7"/>
  <rect x="131" y="98" width="98" height="64" rx="3" fill="none" stroke="url(#gold)" stroke-width="1.4" opacity=".7"/>
  <rect x="242" y="98" width="98" height="64" rx="3" fill="none" stroke="url(#gold)" stroke-width="1.4" opacity=".7"/>
  <rect x="0" y="176" width="360" height="6" fill="url(#gold)" opacity=".85"/></svg>`;
}

// Front pillars to frame the scene (transparent centre).
export function foregroundSvg() {
  const pillar = (x) => `<rect x="${x}" y="0" width="120" height="900" fill="url(#mar)"/>
    ${[18, 42, 66, 90].map((k) => `<line x1="${x + k + 6}" y1="90" x2="${x + k + 6}" y2="800" stroke="#C9B79E" stroke-width="2"/>`).join('')}
    <rect x="${x - 10}" y="40" width="140" height="44" fill="#F1E6D6"/><rect x="${x - 10}" y="78" width="140" height="6" fill="url(#gold)"/>
    <rect x="${x - 12}" y="810" width="144" height="90" fill="#E6D9C6"/><rect x="${x - 12}" y="806" width="144" height="7" fill="url(#gold)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><defs>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7A5A24"/><stop offset=".5" stop-color="#F2D58B"/><stop offset="1" stop-color="#7A5A24"/></linearGradient>
  <linearGradient id="mar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#CBBBA3"/><stop offset=".5" stop-color="#F7F0E5"/><stop offset="1" stop-color="#C2B197"/></linearGradient></defs>
  ${pillar(-70)}${pillar(1550)}</svg>`;
}

// Stylised fashion illustration of a model (original artwork, replaceable).
// 600 x 1000 canvas. `look` selects jewellery overlays.
const SKIN = { base: '#B97F5C', light: '#D29C78', shade: '#8E5A3E' };
export function modelSvg(look = 'base') {
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1500" viewBox="0 0 600 1000"><defs>
  ${defs('yellow', look === 'bridal' ? 'ruby' : look === 'emerald' ? 'emerald' : 'diamond')}
  <linearGradient id="skin" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${SKIN.shade}"/><stop offset=".45" stop-color="${SKIN.light}"/><stop offset="1" stop-color="${SKIN.base}"/></linearGradient>
  <linearGradient id="saree" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1C5546"/><stop offset=".5" stop-color="#123D32"/><stop offset="1" stop-color="#0A241D"/></linearGradient>
  <linearGradient id="silk" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0E3229"/><stop offset=".35" stop-color="#2A6E5B"/><stop offset=".6" stop-color="#155041"/><stop offset="1" stop-color="#0A241D"/></linearGradient>
  <linearGradient id="zari" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8C6A2E"/><stop offset=".4" stop-color="#EBCB85"/><stop offset=".7" stop-color="#C5A059"/><stop offset="1" stop-color="#7A5A24"/></linearGradient>
  <linearGradient id="hair" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3A2419"/><stop offset="1" stop-color="#120A07"/></linearGradient>
  <linearGradient id="blouse" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6E5220"/><stop offset=".5" stop-color="#C5A059"/><stop offset="1" stop-color="#6E5220"/></linearGradient>
  </defs>`;
  // floor shadow
  s += `<ellipse cx="300" cy="975" rx="170" ry="18" fill="#2a1d10" opacity=".28"/>`;
  // back hair / bun
  s += `<circle cx="338" cy="120" r="44" fill="url(#hair)"/>`;
  // neck
  s += `<path d="M276 170 L324 170 L330 232 Q300 246 270 232 Z" fill="url(#skin)"/>`;
  // arms (behind torso)
  s += `<path d="M196 262 Q160 330 168 430 Q172 500 196 560 L222 556 Q208 470 214 410 Q218 340 236 290 Z" fill="url(#skin)"/>`;
  s += `<path d="M404 262 Q446 330 440 430 Q434 500 404 548 Q392 568 372 566 L366 548 Q392 520 404 470 Q414 400 400 330 Z" fill="url(#skin)"/>`;
  // hands
  s += `<ellipse cx="208" cy="574" rx="16" ry="24" fill="${SKIN.base}"/>`;
  s += `<ellipse cx="366" cy="566" rx="18" ry="14" fill="${SKIN.base}"/>`;
  // blouse / torso
  s += `<path d="M206 252 Q300 222 394 252 Q414 300 400 360 Q300 384 200 360 Q188 300 206 252 Z" fill="url(#blouse)"/>`;
  s += `<path d="M262 236 Q300 290 338 236" fill="url(#skin)"/>`;
  // midriff
  s += `<path d="M214 356 Q300 378 390 356 L384 412 Q300 426 218 412 Z" fill="url(#skin)"/>`;
  // saree skirt
  s += `<path d="M214 404 Q300 424 388 404 Q420 600 456 960 Q300 990 144 960 Q182 600 214 404 Z" fill="url(#silk)"/>`;
  for (let i = 0; i < 6; i++) s += `<path d="M${262 + i * 14} 420 Q${250 + i * 16} 700 ${232 + i * 22} 965" stroke="#06201A" stroke-opacity=".35" stroke-width="5" fill="none"/>`;
  // zari border at hem
  s += `<path d="M148 930 Q300 962 452 930 L456 962 Q300 992 144 962 Z" fill="url(#zari)"/>`;
  // pallu over left shoulder across the body
  s += `<path d="M380 246 Q420 250 418 300 L330 560 Q300 640 286 700 L230 690 Q262 560 300 450 Q330 360 380 246 Z" fill="url(#saree)"/>`;
  s += `<path d="M380 246 Q420 250 418 300 L404 336 Q366 300 380 246Z" fill="url(#zari)" opacity=".9"/>`;
  s += `<path d="M296 690 L232 682 L226 700 L292 708 Z" fill="url(#zari)"/>`;
  s += `<path d="M412 300 L300 640" stroke="url(#zari)" stroke-width="8" fill="none"/>`;
  // head
  s += `<ellipse cx="300" cy="118" rx="54" ry="68" fill="url(#skin)"/>`;
  // hair front with centre parting
  s += `<path d="M244 120 Q240 46 300 42 Q362 46 358 118 Q350 80 302 70 Q254 80 244 120 Z" fill="url(#hair)"/>`;
  s += `<path d="M300 44 L300 70" stroke="#C1422E" stroke-width="2.5"/>`;
  // ears
  s += `<ellipse cx="246" cy="128" rx="8" ry="14" fill="${SKIN.shade}"/><ellipse cx="354" cy="128" rx="8" ry="14" fill="${SKIN.shade}"/>`;
  // minimal features: brows, closed-eye lines, lips
  s += `<path d="M268 106 Q280 100 292 106 M308 106 Q320 100 332 106" stroke="#2A1810" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
  s += `<path d="M270 122 Q281 128 292 122 M308 122 Q319 128 330 122" stroke="#2A1810" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  s += `<path d="M300 126 Q296 146 302 150" stroke="${SKIN.shade}" stroke-width="2" fill="none"/>`;
  s += `<path d="M288 164 Q300 172 312 164 Q300 160 288 164Z" fill="#8E2E2A"/>`;
  s += `<circle cx="300" cy="96" r="3.2" fill="#9E2A2A"/>`;

  // ---- jewellery overlays ----
  const necklaceSimple = `<path d="M262 214 Q300 292 338 214" fill="none" stroke="url(#mtH)" stroke-width="3"/>${''}`;
  const pendant = `<path d="M292 262 L308 262 L300 284 Z" fill="url(#dmR)"/><circle cx="300" cy="258" r="4" fill="url(#mt)"/>`;
  const choker = (gemFill) => {
    let c = `<path d="M266 206 Q300 240 334 206" fill="none" stroke="url(#mtH)" stroke-width="10"/>`;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6, x = 266 + 68 * t, y = 206 + 34 * 4 * t * (1 - t) * 0.5 * 2 * 0.5;
      c += `<circle cx="${x}" cy="${y + 2}" r="3.4" fill="${gemFill}"/><circle cx="${x}" cy="${y + 12}" r="2.4" fill="url(#prl)"/>`;
    }
    return c;
  };
  const haram = (gemFill) => {
    let h = `<path d="M252 222 Q300 420 348 222" fill="none" stroke="url(#mtH)" stroke-width="4"/>`;
    for (let i = 1; i < 12; i++) {
      const t = i / 12;
      const x = (1 - t) * (1 - t) * 252 + 2 * (1 - t) * t * 300 + t * t * 348;
      const y = (1 - t) * (1 - t) * 222 + 2 * (1 - t) * t * 420 + t * t * 222;
      h += i % 2 ? `<circle cx="${x}" cy="${y}" r="6" fill="url(#coin)"/>` : `<circle cx="${x}" cy="${y}" r="3.6" fill="url(#prl)"/>`;
    }
    h += `<ellipse cx="300" cy="334" rx="14" ry="18" fill="url(#coin)"/><circle cx="300" cy="332" r="7" fill="${gemFill}"/>`;
    return h;
  };
  const jhumka = (x) => `<circle cx="${x}" cy="140" r="4" fill="url(#mt)"/><path d="M${x - 10} 168 Q${x - 10} 148 ${x} 146 Q${x + 10} 148 ${x + 10} 168 Z" fill="url(#mtH)"/>${[-8, -3, 2, 7].map((d) => `<circle cx="${x + d}" cy="172" r="2.2" fill="url(#prl)"/>`).join('')}`;
  const stud = (x) => `<circle cx="${x}" cy="138" r="5" fill="url(#dmR)"/>`;
  const bangles = (cx, cy) => [0, 9, 18].map((d) => `<ellipse cx="${cx}" cy="${cy + d}" rx="19" ry="6" fill="none" stroke="url(#mtH)" stroke-width="4.5"/>`).join('');
  const tikka = `<path d="M300 46 L300 78" stroke="url(#mt)" stroke-width="1.6"/><circle cx="300" cy="84" r="7" fill="url(#coin)"/><circle cx="300" cy="84" r="3.6" fill="url(#gmR)"/>`;

  const looks = {
    base: necklaceSimple + pendant + stud(246) + stud(354),
    necklaces: choker('url(#dmR)') + haram('url(#gmR)') + stud(246) + stud(354),
    earrings: jhumka(246) + jhumka(354) + necklaceSimple + pendant,
    bangles: bangles(206, 526) + bangles(386, 520) + stud(246) + stud(354) + necklaceSimple,
    rings: bangles(206, 530) + necklaceSimple + pendant + stud(246) + stud(354),
    bracelets: bangles(206, 526) + stud(246) + stud(354) + necklaceSimple + pendant,
    bridal: choker('url(#gmR)') + haram('url(#gmR)') + jhumka(246) + jhumka(354) + bangles(206, 526) + bangles(386, 520) + tikka,
    'new-arrivals': necklaceSimple + pendant + jhumka(246) + jhumka(354),
  };
  s += looks[look] || looks.base;
  s += `</svg>`;
  return s;
}

// Editorial compositions (placeholder art for photography slots)
export function editorialSvg(kind, art, w, h) {
  const backs = {
    emerald: ['#1F5A49', '#0A241D'],
    espresso: ['#3A2E24', '#120D09'],
    champagne: ['#F4E8D6', '#CDB394'],
    ivory: ['#FCF8F1', '#E3D3BC'],
  };
  const [b0, b1] = backs[kind];
  const r = rng(w + h);
  let folds = '';
  for (let i = 0; i < 7; i++) {
    const x = r() * w;
    folds += `<path d="M${x.toFixed(0)} 0 Q${(x + (r() - 0.5) * 300).toFixed(0)} ${h / 2} ${(x + (r() - 0.5) * 200).toFixed(0)} ${h}" stroke="${kind === 'emerald' || kind === 'espresso' ? '#000' : '#8E7356'}" stroke-opacity="${(0.06 + r() * 0.1).toFixed(2)}" stroke-width="${(40 + r() * 90).toFixed(0)}" fill="none" filter="url(#blur)"/>`;
  }
  const scale = Math.min(w, h) / 1000;
  const tx = (w - 1000 * scale) / 2, ty = (h - 1000 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs(art.metal, art.gem)}
  <radialGradient id="bgE" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="${b0}"/><stop offset="1" stop-color="${b1}"/></radialGradient>
  <filter id="blur"><feGaussianBlur stdDeviation="30"/></filter></defs>
  <rect width="${w}" height="${h}" fill="url(#bgE)"/>${folds}
  <ellipse cx="${w / 2}" cy="${h * 0.82}" rx="${w * 0.3}" ry="${h * 0.03}" fill="#000" opacity=".25" filter="url(#blur)"/>
  <g transform="translate(${tx} ${ty}) scale(${scale})">${jewel(art)}</g></svg>`;
}

// Design-sketch composition for the brand story
export function sketchSvg(w, h) {
  const r = rng(3);
  let lines = '';
  for (let i = 0; i < 40; i++) {
    const y = 60 + i * (h / 40);
    lines += `<line x1="0" y1="${y.toFixed(0)}" x2="${w}" y2="${y.toFixed(0)}" stroke="#B8A486" stroke-opacity=".18"/>`;
  }
  let strokes = '';
  for (let k = 0; k < 3; k++) {
    const off = (r() - 0.5) * 6;
    strokes += `<path d="M${w * 0.22 + off} ${h * 0.18} C${w * 0.24} ${h * 0.72} ${w * 0.76} ${h * 0.72} ${w * 0.78 + off} ${h * 0.18}" stroke="#4A3A2A" stroke-opacity=".5" stroke-width="1.4" fill="none"/>`;
  }
  let beads = '';
  for (let i = 1; i < 14; i++) {
    const t = i / 14, u = 1 - t;
    const x = u * u * u * w * 0.22 + 3 * u * u * t * w * 0.24 + 3 * u * t * t * w * 0.76 + t * t * t * w * 0.78;
    const y = u * u * u * h * 0.18 + 3 * u * u * t * h * 0.72 + 3 * u * t * t * h * 0.72 + t * t * t * h * 0.18;
    beads += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i % 2 ? 14 : 8}" fill="none" stroke="#4A3A2A" stroke-opacity=".55" stroke-width="1.5"/>`;
  }
  const leaf = [0, 1, 2, 3, 4].map((i) => `<circle cx="${w * 0.8 - i * 26}" cy="${h * 0.84 + (i % 2) * 14}" r="${10 + i * 3}" fill="#D6B26A" opacity=".75"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="#F3EADC"/>${lines}${strokes}${beads}
  <path d="M${w * 0.5} ${h * 0.6} l26 46 l-26 52 l-26 -52z" fill="none" stroke="#4A3A2A" stroke-opacity=".6" stroke-width="1.6"/>
  <text x="${w * 0.08}" y="${h * 0.93}" font-family="Georgia, serif" font-style="italic" font-size="${w * 0.03}" fill="#6B5843">haram study no. 7</text>
  ${leaf}</svg>`;
}

// Gemstones laid on a velvet tray
export function gemTraySvg(w, h) {
  const r = rng(21);
  const colors = ['ruby', 'emerald', 'sapphire', 'diamond', 'pearl'];
  let g = '';
  for (let i = 0; i < 46; i++) {
    const x = 80 + r() * (w - 160), y = 80 + r() * (h - 160), rad = 14 + r() * 26;
    const c = colors[Math.floor(r() * colors.length)];
    g += `<g filter="url(#drop)">${c === 'pearl' ? `<circle cx="${x}" cy="${y}" r="${rad * 0.8}" fill="url(#prl)"/>` : `<circle cx="${x}" cy="${y}" r="${rad}" fill="url(#g_${c})"/><circle cx="${x}" cy="${y}" r="${rad * 0.55}" fill="#fff" fill-opacity=".12" stroke="#fff" stroke-opacity=".5"/><ellipse cx="${x - rad * 0.3}" cy="${y - rad * 0.35}" rx="${rad * 0.22}" ry="${rad * 0.12}" fill="#fff" fill-opacity=".7"/>`}</g>`;
  }
  const grad = (id, a, b, c) => `<radialGradient id="g_${id}" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="${a}"/><stop offset=".6" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs('yellow', 'diamond')}
  ${grad('ruby', '#FF8A9A', '#B3182F', '#4F0612')}${grad('emerald', '#8DEBC0', '#13704F', '#06301F')}${grad('sapphire', '#9FBFFF', '#1C3F96', '#0A1A47')}${grad('diamond', '#FFFFFF', '#D5E6F0', '#8BA6BA')}
  <radialGradient id="tray" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="#23332C"/><stop offset="1" stop-color="#0C1512"/></radialGradient></defs>
  <rect width="${w}" height="${h}" fill="url(#tray)"/><rect x="30" y="30" width="${w - 60}" height="${h - 60}" rx="18" fill="none" stroke="#C5A059" stroke-opacity=".6" stroke-width="3"/>${g}</svg>`;
}

export function logoSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><g fill="none" stroke="#C5A059" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
  <path d="M60 8 L104 40 L60 112 L16 40 Z"/><path d="M16 40 L104 40 M38 40 L60 8 L82 40 M38 40 L60 112 L82 40"/></g></svg>`;
}
