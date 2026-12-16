// Original, procedurally drawn jewellery illustrations (SVG strings).
// These are placeholder artworks for Phase 1 and are meant to be
// replaced with real product photography.

export const METALS = {
  yellow: { hi: '#FFF1C4', light: '#F2D58B', mid: '#C5A059', dark: '#7A5A24', deep: '#4E3812' },
  rose: { hi: '#FFE3D6', light: '#F1BFA6', mid: '#C98468', dark: '#7E4536', deep: '#4E261C' },
  white: { hi: '#FFFFFF', light: '#ECEEF1', mid: '#BFC4CB', dark: '#6E737B', deep: '#3F434A' },
};

export const GEMS = {
  diamond: { hi: '#FFFFFF', light: '#EEF6FA', mid: '#C8DCE8', dark: '#7F9CB2' },
  ruby: { hi: '#FF9AA8', light: '#E0475B', mid: '#A8182F', dark: '#5C0716' },
  emerald: { hi: '#9BF0C8', light: '#3FB585', mid: '#13704F', dark: '#08392A' },
  sapphire: { hi: '#A9C6FF', light: '#4F7FDB', mid: '#1C3F96', dark: '#0B1F55' },
  pearl: { hi: '#FFFFFF', light: '#FBF5EA', mid: '#E9DCC8', dark: '#B9A58A' },
};


// ---------- defs ----------
export function defs(metalKey, gemKey) {
  const m = METALS[metalKey];
  const g = GEMS[gemKey] || GEMS.diamond;
  const d = GEMS.diamond;
  const p = GEMS.pearl;
  return `
  <linearGradient id="mt" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${m.dark}"/><stop offset=".22" stop-color="${m.light}"/>
    <stop offset=".38" stop-color="${m.hi}"/><stop offset=".55" stop-color="${m.mid}"/>
    <stop offset=".78" stop-color="${m.light}"/><stop offset="1" stop-color="${m.dark}"/>
  </linearGradient>
  <linearGradient id="mtH" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="${m.deep}"/><stop offset=".25" stop-color="${m.light}"/>
    <stop offset=".42" stop-color="${m.hi}"/><stop offset=".6" stop-color="${m.mid}"/>
    <stop offset=".85" stop-color="${m.light}"/><stop offset="1" stop-color="${m.dark}"/>
  </linearGradient>
  <linearGradient id="mtBack" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="${m.deep}"/><stop offset=".5" stop-color="${m.dark}"/><stop offset="1" stop-color="${m.deep}"/>
  </linearGradient>
  <radialGradient id="coin" cx=".38" cy=".35" r=".75">
    <stop offset="0" stop-color="${m.hi}"/><stop offset=".45" stop-color="${m.light}"/><stop offset="1" stop-color="${m.dark}"/>
  </radialGradient>
  <linearGradient id="gm" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${g.hi}"/><stop offset=".35" stop-color="${g.light}"/>
    <stop offset=".7" stop-color="${g.mid}"/><stop offset="1" stop-color="${g.dark}"/>
  </linearGradient>
  <radialGradient id="gmR" cx=".4" cy=".35" r=".7">
    <stop offset="0" stop-color="${g.hi}"/><stop offset=".4" stop-color="${g.light}"/>
    <stop offset=".8" stop-color="${g.mid}"/><stop offset="1" stop-color="${g.dark}"/>
  </radialGradient>
  <radialGradient id="dmR" cx=".4" cy=".35" r=".7">
    <stop offset="0" stop-color="${d.hi}"/><stop offset=".45" stop-color="${d.light}"/>
    <stop offset=".85" stop-color="${d.mid}"/><stop offset="1" stop-color="${d.dark}"/>
  </radialGradient>
  <radialGradient id="prl" cx=".36" cy=".32" r=".72">
    <stop offset="0" stop-color="${p.hi}"/><stop offset=".45" stop-color="${p.light}"/>
    <stop offset=".85" stop-color="${p.mid}"/><stop offset="1" stop-color="${p.dark}"/>
  </radialGradient>
  <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="16"/></filter>
  <filter id="drop" x="-20%" y="-20%" width="140%" height="140%">
    <feDropShadow dx="0" dy="6" stdDeviation="7" flood-color="#2a1d10" flood-opacity=".28"/>
  </filter>`;
}

// ---------- geometry helpers ----------
export function cubic(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
}
const cpath = (c) => `M${c[0]} C${c[1]} ${c[2]} ${c[3]}`;
function samples(c, n, t0 = 0, t1 = 1) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? (t0 + t1) / 2 : t0 + ((t1 - t0) * i) / (n - 1);
    out.push(cubic(c[0], c[1], c[2], c[3], t));
  }
  return out;
}
const ellPt = (cx, cy, rx, ry, a) => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];

// ---------- primitives ----------
export function roundGem(cx, cy, r, fill = 'url(#gmR)') {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i + Math.PI / 8;
    pts.push(`${(cx + r * 0.55 * Math.cos(a)).toFixed(1)},${(cy + r * 0.55 * Math.sin(a)).toFixed(1)}`);
  }
  let rays = '';
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i;
    rays += `M${(cx + r * 0.55 * Math.cos(a + Math.PI / 8)).toFixed(1)} ${(cy + r * 0.55 * Math.sin(a + Math.PI / 8)).toFixed(1)} L${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)} `;
  }
  return `<g><circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>
  <polygon points="${pts.join(' ')}" fill="#ffffff" fill-opacity=".14" stroke="#ffffff" stroke-opacity=".55" stroke-width="${Math.max(0.6, r / 22)}"/>
  <path d="${rays}" stroke="#ffffff" stroke-opacity=".38" stroke-width="${Math.max(0.5, r / 28)}" fill="none"/>
  <ellipse cx="${cx - r * 0.32}" cy="${cy - r * 0.36}" rx="${r * 0.22}" ry="${r * 0.12}" fill="#fff" fill-opacity=".75" transform="rotate(-30 ${cx - r * 0.32} ${cy - r * 0.36})"/></g>`;
}
export function setGem(cx, cy, r, fill) {
  return `<circle cx="${cx}" cy="${cy}" r="${r * 1.22}" fill="url(#mt)"/>${roundGem(cx, cy, r, fill)}`;
}
export function pearl(cx, cy, r) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#prl)"/><ellipse cx="${cx - r * 0.3}" cy="${cy - r * 0.35}" rx="${r * 0.28}" ry="${r * 0.18}" fill="#fff" fill-opacity=".8"/>`;
}
export function coin(cx, cy, r) {
  return `<g filter="url(#drop)"><circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#coin)"/>
  <circle cx="${cx}" cy="${cy}" r="${r * 0.78}" fill="none" stroke="#7A5A24" stroke-opacity=".55" stroke-width="${r * 0.06}" stroke-dasharray="${r * 0.12} ${r * 0.1}"/>
  <path d="M${cx} ${cy - r * 0.45} q${r * 0.3} ${r * 0.3} 0 ${r * 0.9} q${-r * 0.3} ${-r * 0.3} 0 ${-r * 0.9}z" fill="#7A5A24" fill-opacity=".35"/></g>`;
}
function brilliantSide(cx, top, w) {
  const h1 = w * 0.34, h2 = w * 0.62;
  const x0 = cx - w / 2, x1 = cx + w / 2;
  return `<g>
  <path d="M${x0} ${top + h1} L${x1} ${top + h1} L${cx + w * 0.28} ${top} L${cx - w * 0.28} ${top} Z" fill="url(#dmR)"/>
  <path d="M${x0} ${top + h1} L${x1} ${top + h1} L${cx} ${top + h1 + h2} Z" fill="url(#gm)"/>
  <path d="M${cx - w * 0.28} ${top} L${cx - w * 0.14} ${top + h1} L${cx} ${top} L${cx + w * 0.14} ${top + h1} L${cx + w * 0.28} ${top} M${x0} ${top + h1} L${x1} ${top + h1}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="${w / 90}"/>
  <path d="M${cx - w * 0.14} ${top + h1} L${cx} ${top + h1 + h2} L${cx + w * 0.14} ${top + h1}" fill="none" stroke="#2c4152" stroke-opacity=".35" stroke-width="${w / 110}"/></g>`;
}
function chain(c, width = 5) {
  return `<path d="${cpath(c)}" fill="none" stroke="url(#mtH)" stroke-width="${width}" stroke-linecap="round"/>
  <path d="${cpath(c)}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="${width * 0.35}" stroke-dasharray="${width * 1.6} ${width * 1.2}" stroke-linecap="round"/>`;
}

// ---------- jewellery ----------
function ring(v, gem) {
  const cx = 500, cy = 610, rx = 215, ry = 92;
  const gemFill = gem === 'diamond' ? 'url(#dmR)' : 'url(#gmR)';
  let s = '';
  s += `<path d="M${cx - rx} ${cy} A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}" fill="none" stroke="url(#mtBack)" stroke-width="30"/>`;
  s += `<path d="M${cx - rx} ${cy} A${rx} ${ry} 0 0 0 ${cx + rx} ${cy}" fill="none" stroke="url(#mtH)" stroke-width="${v === 'eternity' ? 46 : 40}"/>`;
  s += `<path d="M${cx - rx * 0.62} ${cy + ry * 0.75} A${rx} ${ry} 0 0 0 ${cx + rx * 0.1} ${cy + ry * 0.99}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="6" stroke-linecap="round"/>`;
  const top = cy - ry;
  if (v === 'solitaire') {
    s += `<path d="M${cx - 34} ${top + 6} L${cx + 34} ${top + 6} L${cx + 24} ${top - 28} L${cx - 24} ${top - 28} Z" fill="url(#mt)"/>`;
    s += `<path d="M${cx - 52} ${top - 110} L${cx - 30} ${top - 8} M${cx + 52} ${top - 110} L${cx + 30} ${top - 8}" stroke="url(#mt)" stroke-width="9" stroke-linecap="round"/>`;
    s += brilliantSide(cx, top - 150, 130);
  } else if (v === 'halo') {
    s += `<path d="M${cx - 40} ${top + 8} L${cx + 40} ${top + 8} L${cx + 26} ${top - 30} L${cx - 26} ${top - 30} Z" fill="url(#mt)"/>`;
    const gy = top - 78;
    s += `<circle cx="${cx}" cy="${gy}" r="78" fill="url(#mt)"/>`;
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 * i) / 16;
      s += roundGem(cx + 64 * Math.cos(a), gy + 64 * Math.sin(a), 11, 'url(#dmR)');
    }
    s += roundGem(cx, gy, 48, gemFill);
  } else if (v === 'eternity') {
    for (let i = 0; i <= 14; i++) {
      const a = Math.PI * (0.06 + (0.88 * i) / 14);
      const [x, y] = ellPt(cx, cy, rx, ry, a);
      s += roundGem(x, y, 17, 'url(#dmR)');
    }
  } else if (v === 'cocktail') {
    const gy = top - 62;
    s += `<path d="M${cx - 60} ${top + 10} L${cx + 60} ${top + 10} L${cx + 40} ${top - 30} L${cx - 40} ${top - 30} Z" fill="url(#mt)"/>`;
    s += `<ellipse cx="${cx}" cy="${gy}" rx="98" ry="76" fill="url(#mt)"/>`;
    s += `<ellipse cx="${cx}" cy="${gy}" rx="80" ry="60" fill="url(#gmR)"/>`;
    s += `<rect x="${cx - 46}" y="${gy - 30}" width="92" height="60" rx="14" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2"/>`;
    s += `<path d="M${cx - 80} ${gy} L${cx - 46} ${gy} M${cx + 46} ${gy} L${cx + 80} ${gy} M${cx} ${gy - 60} L${cx} ${gy - 30} M${cx} ${gy + 30} L${cx} ${gy + 60}" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>`;
    s += `<ellipse cx="${cx - 32}" cy="${gy - 28}" rx="20" ry="9" fill="#fff" fill-opacity=".55" transform="rotate(-25 ${cx - 32} ${gy - 28})"/>`;
    s += roundGem(cx - 118, top - 6, 18, 'url(#dmR)') + roundGem(cx + 118, top - 6, 18, 'url(#dmR)');
  } else if (v === 'twin') {
    s += `<path d="M${cx - 80} ${top + 8} L${cx + 80} ${top + 8} L${cx + 60} ${top - 20} L${cx - 60} ${top - 20} Z" fill="url(#mt)"/>`;
    s += setGem(cx - 46, top - 52, 40, gemFill) + setGem(cx + 46, top - 52, 40, 'url(#dmR)');
  }
  return `<g filter="url(#drop)">${s}</g>`;
}

function necklace(v, gem) {
  const gemFill = gem === 'diamond' ? 'url(#dmR)' : 'url(#gmR)';
  let s = '';
  if (v === 'pendant') {
    const c = [[230, 150], [250, 660], [750, 660], [770, 150]];
    s += chain(c, 6);
    const [bx, by] = cubic(...c, 0.5);
    s += `<circle cx="${bx}" cy="${by + 8}" r="13" fill="none" stroke="url(#mt)" stroke-width="7"/>`;
    s += `<path d="M${bx - 26} ${by + 26} L${bx + 26} ${by + 26} L${bx + 18} ${by + 56} L${bx - 18} ${by + 56} Z" fill="url(#mt)"/>`;
    s += brilliantSide(bx, by + 30, 112);
  } else if (v === 'pearls') {
    const c = [[230, 140], [240, 700], [760, 700], [770, 140]];
    s += `<path d="${cpath(c)}" fill="none" stroke="#bfa98a" stroke-width="2"/>`;
    for (const [x, y] of samples(c, 34, 0.02, 0.98)) s += pearl(x, y, 19);
    const [cxp, cyp] = cubic(...c, 0.5);
    s += `<rect x="${cxp - 22}" y="${cyp - 14}" width="44" height="28" rx="10" fill="url(#mt)"/>`;
  } else if (v === 'temple') {
    const c = [[210, 110], [190, 880], [810, 880], [790, 110]];
    s += chain(c, 7);
    const pts = samples(c, 15, 0.12, 0.88);
    pts.forEach(([x, y], i) => {
      s += coin(x, y + 22, 32);
      if (i < pts.length - 1) {
        const [x2, y2] = pts[i + 1];
        s += roundGem((x + x2) / 2, (y + y2) / 2 + 6, 9, gemFill);
      }
    });
    const [mx, my] = cubic(...c, 0.5);
    s += `<g filter="url(#drop)"><ellipse cx="${mx}" cy="${my + 80}" rx="74" ry="92" fill="url(#coin)"/>
      <ellipse cx="${mx}" cy="${my + 80}" rx="58" ry="74" fill="none" stroke="#7A5A24" stroke-opacity=".5" stroke-width="4" stroke-dasharray="6 5"/></g>`;
    s += roundGem(mx, my + 72, 34, gemFill);
    for (let i = -2; i <= 2; i++) s += pearl(mx + i * 26, my + 186 - Math.abs(i) * 8, 11);
  } else if (v === 'choker') {
    const c = [[250, 260], [265, 560], [735, 560], [750, 260]];
    s += `<path d="${cpath(c)}" fill="none" stroke="url(#mtH)" stroke-width="34" stroke-linecap="round"/>`;
    const pts = samples(c, 13, 0.08, 0.92);
    for (const [x, y] of pts) {
      s += `<rect x="${x - 18}" y="${y - 18}" width="36" height="36" rx="5" fill="url(#mt)" transform="rotate(45 ${x} ${y})"/>`;
      s += roundGem(x, y, 13, gemFill);
      s += `<line x1="${x}" y1="${y + 20}" x2="${x}" y2="${y + 52}" stroke="url(#mt)" stroke-width="3"/>`;
      s += `<path d="M${x} ${y + 50} q10 14 0 28 q-10 -14 0 -28z" fill="url(#coin)"/>`;
    }
  } else if (v === 'layered') {
    const cs = [
      [[250, 150], [270, 470], [730, 470], [750, 150]],
      [[235, 150], [250, 600], [750, 600], [765, 150]],
      [[220, 150], [230, 730], [770, 730], [780, 150]],
    ];
    cs.forEach((c, i) => {
      s += chain(c, 4 + i);
      const [x, y] = cubic(...c, 0.5);
      s += `<circle cx="${x}" cy="${y + 20 + i * 4}" r="${16 + i * 6}" fill="url(#coin)" filter="url(#drop)"/>`;
      if (i === 1) s += roundGem(x, y + 24, 9, 'url(#dmR)');
    });
  }
  return `<g filter="url(#drop)">${s}</g>`;
}

function earringPairBoth(fn) {
  return `<g filter="url(#drop)">${fn(360)}${fn(640)}</g>`;
}
function earrings(v, gem, single = false) {
  const gemFill = gem === 'diamond' ? 'url(#dmR)' : 'url(#gmR)';
  const earringPair = single ? (fn) => `<g filter="url(#drop)">${fn(500)}</g>` : earringPairBoth;
  if (v === 'jhumka')
    return earringPair((x) => {
      let s = setGem(x, 270, 26, 'url(#gmR)');
      s += `<rect x="${x - 6}" y="300" width="12" height="40" rx="4" fill="url(#mt)"/>`;
      s += `<path d="M${x - 92} 520 C${x - 92} 400 ${x - 40} 340 ${x} 340 C${x + 40} 340 ${x + 92} 400 ${x + 92} 520 Z" fill="url(#mtH)"/>`;
      s += `<path d="M${x - 70} 470 C${x - 50} 420 ${x + 50} 420 ${x + 70} 470" fill="none" stroke="#7A5A24" stroke-opacity=".5" stroke-width="4" stroke-dasharray="5 6"/>`;
      s += `<path d="M${x - 92} 520 Q${x} 550 ${x + 92} 520" fill="none" stroke="url(#mt)" stroke-width="10"/>`;
      for (let i = 0; i < 9; i++) {
        const px = x - 84 + i * 21;
        s += `<line x1="${px}" y1="528" x2="${px}" y2="${560 + (i % 2) * 14}" stroke="url(#mt)" stroke-width="2"/>`;
        s += pearl(px, 572 + (i % 2) * 14, 10);
      }
      return s;
    });
  if (v === 'studs')
    return earringPair((x) => {
      let s = '';
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (Math.PI / 2) * i;
        s += `<circle cx="${x + 84 * Math.cos(a)}" cy="${500 + 84 * Math.sin(a)}" r="12" fill="url(#mt)"/>`;
      }
      return s + `<circle cx="${x}" cy="500" r="86" fill="url(#mt)"/>` + roundGem(x, 500, 78, 'url(#dmR)');
    });
  if (v === 'drop')
    return earringPair((x) => {
      let s = setGem(x, 260, 24, 'url(#dmR)');
      s += `<rect x="${x - 4}" y="286" width="8" height="70" rx="4" fill="url(#mt)"/>`;
      s += `<path d="M${x} 350 C${x + 90} 470 ${x + 80} 640 ${x} 650 C${x - 80} 640 ${x - 90} 470 ${x} 350 Z" fill="url(#mt)"/>`;
      s += `<path d="M${x} 372 C${x + 72} 480 ${x + 64} 626 ${x} 632 C${x - 64} 626 ${x - 72} 480 ${x} 372 Z" fill="${gemFill}"/>`;
      s += `<path d="M${x} 380 L${x} 626 M${x - 50} 520 L${x + 50} 520" stroke="#fff" stroke-opacity=".3" stroke-width="2"/>`;
      s += `<ellipse cx="${x - 22}" cy="460" rx="12" ry="30" fill="#fff" fill-opacity=".45" transform="rotate(20 ${x - 22} 460)"/>`;
      return s;
    });
  if (v === 'hoops')
    return earringPair((x) => {
      const d = x < 500 ? -1 : 1;
      return `<ellipse cx="${x}" cy="480" rx="112" ry="150" fill="none" stroke="url(#mtH)" stroke-width="22" transform="rotate(${d * 8} ${x} 480)"/>
      <ellipse cx="${x}" cy="480" rx="112" ry="150" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="5" stroke-dasharray="120 900" transform="rotate(${d * 8} ${x} 480)"/>`;
    });
  // petal
  return earringPair((x) => {
    let s = '';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (Math.PI * 2 * i) / 5;
      s += setGem(x + 56 * Math.cos(a), 480 + 56 * Math.sin(a), 34, 'url(#dmR)');
    }
    return s + setGem(x, 480, 22, 'url(#dmR)');
  });
}

function bangleShape(cy, rx, ry, w, extra = '') {
  const cx = 500;
  return `<path d="M${cx - rx} ${cy} A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}" fill="none" stroke="url(#mtBack)" stroke-width="${w * 0.8}"/>
  <path d="M${cx - rx} ${cy} A${rx} ${ry} 0 0 0 ${cx + rx} ${cy}" fill="none" stroke="url(#mtH)" stroke-width="${w}"/>
  <path d="M${cx - rx * 0.6} ${cy + ry * 0.78} A${rx} ${ry} 0 0 0 ${cx} ${cy + ry}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="${w * 0.14}" stroke-linecap="round"/>${extra}`;
}
function alongFront(cy, rx, ry, n, fn) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.08 + (0.84 * i) / (n - 1));
    const [x, y] = ellPt(500, cy, rx, ry, a);
    s += fn(x, y, i);
  }
  return s;
}
function bangles(v, gem) {
  const gemFill = gem === 'diamond' ? 'url(#dmR)' : 'url(#gmR)';
  let s = '';
  if (v === 'kada') {
    for (const cy of [470, 590]) {
      s += bangleShape(cy, 250, 98, 64);
      s += alongFront(cy, 250, 98, 15, (x, y) => `<circle cx="${x}" cy="${y}" r="9" fill="none" stroke="#7A5A24" stroke-opacity=".55" stroke-width="3"/>`);
      s += alongFront(cy, 250, 98, 3, (x, y, i) => (i === 1 ? roundGem(x, y, 16, gemFill) : ''));
    }
  } else if (v === 'stack') {
    for (const cy of [440, 530, 620]) {
      s += bangleShape(cy, 250, 96, 30);
      s += alongFront(cy, 250, 96, 17, (x, y) => roundGem(x, y, 8, gemFill));
    }
  } else if (v === 'twist') {
    const cy = 540;
    s += bangleShape(cy, 260, 104, 44);
    s += `<path d="M240 ${cy} A260 104 0 0 0 760 ${cy}" fill="none" stroke="#7E4536" stroke-opacity=".45" stroke-width="40" stroke-dasharray="4 18"/>`;
  } else if (v === 'polki') {
    const cy = 540;
    s += bangleShape(cy, 260, 104, 52);
    s += alongFront(cy, 260, 104, 11, (x, y) => `<rect x="${x - 17}" y="${y - 17}" width="34" height="34" rx="9" fill="url(#mt)"/><rect x="${x - 13}" y="${y - 13}" width="26" height="26" rx="7" fill="url(#dmR)"/><path d="M${x - 8} ${y - 6} L${x + 6} ${y - 9}" stroke="#fff" stroke-width="2" stroke-opacity=".8"/>`);
  } else {
    const cy = 540;
    s += bangleShape(cy, 260, 104, 26);
    s += alongFront(cy, 260, 104, 13, (x, y) => `<circle cx="${x}" cy="${y + 26}" r="14" fill="none" stroke="url(#mt)" stroke-width="5"/><circle cx="${x}" cy="${y + 26}" r="4" fill="url(#mt)"/>`);
  }
  return `<g filter="url(#drop)">${s}</g>`;
}

function bracelet(v, gem) {
  const cx = 500, cy = 540, rx = 270, ry = 110;
  const gemFill = gem === 'diamond' ? 'url(#dmR)' : 'url(#gmR)';
  let s = '';
  if (v === 'tennis') {
    for (let i = 0; i < 22; i++) {
      const a = Math.PI + (Math.PI * i) / 21;
      const [x, y] = ellPt(cx, cy, rx, ry, a);
      s += `<g opacity=".6">${setGem(x, y, 11, 'url(#dmR)')}</g>`;
    }
    for (let i = 0; i < 24; i++) {
      const a = (Math.PI * i) / 23;
      const [x, y] = ellPt(cx, cy, rx, ry, a);
      s += setGem(x, y, 16, 'url(#dmR)');
    }
  } else if (v === 'link') {
    for (let i = 0; i < 34; i++) {
      const a = (Math.PI * 2 * i) / 34;
      const [x, y] = ellPt(cx, cy, rx, ry, a);
      const back = Math.sin(a) < 0;
      const deg = (Math.atan2(ry * Math.cos(a), -rx * Math.sin(a)) * 180) / Math.PI;
      s += `<ellipse cx="${x}" cy="${y}" rx="26" ry="15" fill="none" stroke="${back ? 'url(#mtBack)' : 'url(#mtH)'}" stroke-width="7" transform="rotate(${deg} ${x} ${y})"${back ? ' opacity=".7"' : ''}/>`;
    }
  } else if (v === 'pearl') {
    s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="url(#mtH)" stroke-width="4"/>`;
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.1 + (0.8 * i) / 8);
      const [x, y] = ellPt(cx, cy, rx, ry, a);
      s += `<line x1="${x}" y1="${y}" x2="${x}" y2="${y + 22}" stroke="url(#mt)" stroke-width="2"/>` + pearl(x, y + 34, 15);
    }
  } else {
    // cuff with lotus
    s += `<path d="M${cx - rx} ${cy - 10} A${rx} ${ry} 0 0 0 ${cx + rx} ${cy - 10}" fill="none" stroke="url(#mtH)" stroke-width="86" stroke-linecap="round"/>`;
    const lx = cx, ly = cy + ry - 4;
    for (let i = -2; i <= 2; i++) {
      s += `<path d="M${lx} ${ly + 22} C${lx + i * 18 - 16} ${ly - 6} ${lx + i * 22} ${ly - 30} ${lx + i * 22} ${ly - 30} C${lx + i * 22} ${ly - 30} ${lx + i * 18 + 16} ${ly - 6} ${lx} ${ly + 22}Z" fill="none" stroke="#7E4536" stroke-opacity=".6" stroke-width="3"/>`;
    }
    s += roundGem(lx, ly + 8, 10, gemFill);
  }
  return `<g filter="url(#drop)">${s}</g>`;
}

function bridal(v, gem, opts = {}) {
  const gemFill = gem === 'diamond' ? 'url(#dmR)' : 'url(#gmR)';
  let s = '';
  if (v === 'tikka') {
    s += chain([[500, 80], [500, 200], [500, 300], [500, 430]], 6);
    if (!opts.wear) {
      s += chain([[500, 120], [380, 160], [300, 210], [250, 300]], 4);
      s += chain([[500, 120], [620, 160], [700, 210], [750, 300]], 4);
    }
    s += `<g filter="url(#drop)"><circle cx="500" cy="540" r="120" fill="url(#coin)"/><circle cx="500" cy="540" r="98" fill="none" stroke="#7A5A24" stroke-opacity=".5" stroke-width="4" stroke-dasharray="7 6"/></g>`;
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * 2 * i) / 12;
      s += pearl(500 + 108 * Math.cos(a), 540 + 108 * Math.sin(a), 10);
    }
    s += roundGem(500, 540, 62, gemFill);
    s += `<circle cx="500" cy="430" r="16" fill="url(#mt)"/>`;
    for (let i = -3; i <= 3; i++) s += `<line x1="${500 + i * 30}" y1="${652 - Math.abs(i) * 8}" x2="${500 + i * 30}" y2="${700 - Math.abs(i) * 8}" stroke="url(#mt)" stroke-width="2"/>` + pearl(500 + i * 30, 712 - Math.abs(i) * 8, 12);
    return `<g filter="url(#drop)">${s}</g>`;
  }
  // full set: haram + choker + jhumkas
  const long = [[250, 120], [220, 900], [780, 900], [750, 120]];
  s += chain(long, 6);
  const pts = samples(long, 17, 0.1, 0.9);
  pts.forEach(([x, y], i) => {
    s += i % 2 ? pearl(x, y, 13) : coin(x, y + 10, 24);
  });
  const [mx, my] = cubic(...long, 0.5);
  s += `<g filter="url(#drop)"><path d="M${mx} ${my - 20} C${mx + 90} ${my + 20} ${mx + 70} ${my + 150} ${mx} ${my + 170} C${mx - 70} ${my + 150} ${mx - 90} ${my + 20} ${mx} ${my - 20}Z" fill="url(#coin)"/></g>`;
  s += roundGem(mx, my + 70, 40, gemFill);
  const ch = [[300, 200], [310, 470], [690, 470], [700, 200]];
  s += `<path d="${cpath(ch)}" fill="none" stroke="url(#mtH)" stroke-width="30" stroke-linecap="round"/>`;
  for (const [x, y] of samples(ch, 11, 0.06, 0.94)) {
    s += setGem(x, y, 12, gemFill);
    s += `<line x1="${x}" y1="${y + 16}" x2="${x}" y2="${y + 44}" stroke="url(#mt)" stroke-width="2"/>` + pearl(x, y + 54, 9);
  }
  for (const x of opts.noEars ? [] : [130, 870]) {
    s += setGem(x, 360, 18, gemFill);
    s += `<path d="M${x - 58} 520 C${x - 58} 440 ${x - 26} 400 ${x} 400 C${x + 26} 400 ${x + 58} 440 ${x + 58} 520 Z" fill="url(#mtH)"/>`;
    for (let i = 0; i < 6; i++) s += pearl(x - 50 + i * 20, 536 + (i % 2) * 10, 8);
    s += `<rect x="${x - 4}" y="378" width="8" height="24" fill="url(#mt)"/>`;
  }
  return `<g filter="url(#drop)">${s}</g>`;
}

const SCALE = { ring: 1.3, earrings: 1.15, bangles: 1.18, bracelet: 1.2, necklace: 1.04, bridal: 1 };
export function jewel(art) {
  const k = SCALE[art.kind] || 1;
  return `<g transform="translate(500 520) scale(${k}) translate(-500 -520)">${jewelRaw(art)}</g>`;
}
function jewelRaw(art) {
  const { kind, variant, gem } = art;
  switch (kind) {
    case 'ring': return ring(variant, gem);
    case 'necklace': return necklace(variant, gem);
    case 'earrings': return earrings(variant, gem);
    case 'bangles': return bangles(variant, gem);
    case 'bracelet': return bracelet(variant, gem);
    case 'bridal': return bridal(variant, gem);
    default: return '';
  }
}

// ---------- "worn" versions for the model photo ----------
// Each is drawn on a transparent 1000 x 1000 canvas. Earrings are a single
// earring whose attachment point is moved to (500, 150).
export const EAR_ANCHOR = { jhumka: 238, drop: 231, hoops: 330, studs: 500, petal: 480 };
export const EAR_SCALE = { jhumka: 0.5, drop: 0.5, hoops: 0.4, studs: 0.2, petal: 0.28 };
export const NECK_TOP = { pendant: 150, pearls: 140, temple: 110, choker: 290, layered: 150, set: 150 };

export function wearSvg(art, part) {
  let body = '';
  if (part === 'neck') body = art.kind === 'bridal' ? bridal('set', art.gem, { noEars: true }) : necklace(art.variant, art.gem);
  if (part === 'ear') {
    const v = art.kind === 'bridal' ? 'jhumka' : art.variant;
    body = `<g transform="translate(0 ${150 - EAR_ANCHOR[v]})">${earrings(v, art.gem, true)}</g>`;
  }
  if (part === 'tikka') body = bridal('tikka', art.gem, { wear: true });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 1000 1000"><defs>${defs(art.metal, art.gem)}</defs>${body}</svg>`;
}

// Studio product shot: ivory backdrop + soft floor shadow
export function productSvg(art, { transparent = false, backdrop = 'ivory', size = 1000 } = {}) {
  const bgs = {
    ivory: ['#FCF8F1', '#EADCC6'],
    champagne: ['#F3E6D3', '#D8BFA5'],
    emerald: ['#1F5A49', '#0B2A22'],
    espresso: ['#3A2E24', '#16110D'],
  };
  const [b0, b1] = bgs[backdrop];
  const bg = transparent
    ? ''
    : `<rect width="1000" height="1000" fill="url(#bg)"/>
       <ellipse cx="500" cy="860" rx="300" ry="34" fill="#3b2a18" opacity="${backdrop === 'ivory' || backdrop === 'champagne' ? 0.16 : 0.4}" filter="url(#soft)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1000 1000">
  <defs>${defs(art.metal, art.gem)}
  <radialGradient id="bg" cx=".5" cy=".4" r=".75"><stop offset="0" stop-color="${b0}"/><stop offset="1" stop-color="${b1}"/></radialGradient></defs>
  ${bg}${jewel(art)}</svg>`;
}
