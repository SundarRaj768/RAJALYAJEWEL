/**
 * Site themes. Every colour on the customer site comes from these tokens
 * (CSS variables), so the owner can switch the look from the admin without a
 * redeploy. Token meaning:
 *   night / night2 / onNight : the "feature" surfaces (header, showroom panels, studio) and text on them
 *   day / ink                : light reading surfaces and body text
 *   gold / goldLight / goldDark / goldHover : accent (buttons, rules), accent text on night, accent text on day, button hover
 *   champagne                : small labels on night
 *   emerald / emeraldDeep    : deep feature panels (signature, gallery tiles)
 *   page                     : page background (can be a gradient)
 */
export interface ThemeTokens {
  night: string;
  night2: string;
  onNight: string;
  day: string;
  ink: string;
  gold: string;
  goldLight: string;
  goldDark: string;
  goldHover: string;
  champagne: string;
  emerald: string;
  emeraldDeep: string;
  /** soft panel behind product photos and quiet sections */
  soft: string;
  page: string;
  scheme: 'light' | 'dark';
}

export type PresetId = 'blush-pearl' | 'mint-pearl' | 'lavender-pearl' | 'ivory-gold' | 'noir-gold';

export interface ThemeSetting {
  preset: PresetId;
  /** optional owner overrides (hex colours) */
  accent?: string;
  tint?: string;
}

export const PRESETS: Record<PresetId, { label: string; description: string; tokens: ThemeTokens }> = {
  'blush-pearl': {
    label: 'Blush Pearl',
    description: 'White with a soft pink gradient and rose-gold accents',
    tokens: {
      night: '#fff5f8', night2: '#fdecf2', onNight: '#3b2230', day: '#ffffff', ink: '#3b2230',
      gold: '#d9849f', goldLight: '#a8496a', goldDark: '#8f3a5a', goldHover: '#e7a1b7',
      champagne: '#8e5d70', emerald: '#fbe6ee', emeraldDeep: '#f6d9e4',
      soft: '#f9dfe8', page: 'linear-gradient(165deg, #ffffff 0%, #fff3f7 38%, #fde3ec 100%)', scheme: 'light',
    },
  },
  'mint-pearl': {
    label: 'Mint Pearl',
    description: 'White with a fresh mint tint and jade accents',
    tokens: {
      night: '#f4fbf8', night2: '#e7f6ef', onNight: '#1f3530', day: '#ffffff', ink: '#1f3530',
      gold: '#5fae96', goldLight: '#2d7563', goldDark: '#25604f', goldHover: '#84c6b1',
      champagne: '#4c7266', emerald: '#e3f4ec', emeraldDeep: '#d3ede1',
      soft: '#dcf0e6', page: 'linear-gradient(165deg, #ffffff 0%, #f1faf6 40%, #dff3ea 100%)', scheme: 'light',
    },
  },
  'lavender-pearl': {
    label: 'Lavender Pearl',
    description: 'White with lavender and soft violet accents',
    tokens: {
      night: '#f9f6fe', night2: '#f0e9fc', onNight: '#2e2540', day: '#ffffff', ink: '#2e2540',
      gold: '#a98bdb', goldLight: '#6d4fa8', goldDark: '#5b3f92', goldHover: '#c2abe8',
      champagne: '#6c5c88', emerald: '#efe7fb', emeraldDeep: '#e4d8f7',
      soft: '#e9e0f8', page: 'linear-gradient(165deg, #ffffff 0%, #f7f2fe 40%, #ebe0fb 100%)', scheme: 'light',
    },
  },
  'ivory-gold': {
    label: 'Ivory Gold',
    description: 'Warm white with classic gold',
    tokens: {
      night: '#fbf7f0', night2: '#f4ecdf', onNight: '#2a2118', day: '#ffffff', ink: '#2a2118',
      gold: '#c5a059', goldLight: '#86652a', goldDark: '#7a5a22', goldHover: '#d9bb7c',
      champagne: '#7c6450', emerald: '#f3ead9', emeraldDeep: '#ecdfc8',
      soft: '#efe3cf', page: 'linear-gradient(165deg, #ffffff 0%, #fbf6ee 45%, #f3e7d3 100%)', scheme: 'light',
    },
  },
  'noir-gold': {
    label: 'Noir Gold',
    description: 'The original dark espresso and emerald with gold',
    tokens: {
      night: '#211a14', night2: '#17100a', onNight: '#f5efe6', day: '#f5efe6', ink: '#211a14',
      gold: '#c5a059', goldLight: '#e3c78a', goldDark: '#7a5a22', goldHover: '#e3c78a',
      champagne: '#d8bfa5', emerald: '#123d32', emeraldDeep: '#0a241d',
      soft: '#d8bfa5', page: '#211a14', scheme: 'dark',
    },
  },
};

export const DEFAULT_THEME: ThemeSetting = { preset: 'blush-pearl' };

// ------------------------------------------------------------------ colour helpers
const HEX = /^#([0-9a-f]{6})$/i;
export const isHex = (s: unknown): s is string => typeof s === 'string' && HEX.test(s);

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function hex([r, g, b]: [number, number, number]) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}
const mix = (a: string, b: string, t: number) => {
  const x = rgb(a), y = rgb(b);
  return hex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
};
export function luminance(c: string) {
  const [r, g, b] = rgb(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a: string, b: string) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
/** Darkens (or lightens on dark themes) until the colour reaches the contrast target on `bg`. */
function readable(c: string, bg: string, target: number, toward: string) {
  let out = c;
  for (let i = 0; i < 20 && contrast(out, bg) < target; i++) out = mix(out, toward, 0.12);
  return out;
}

/** Final tokens for a theme setting, with owner overrides and readable text guaranteed. */
export function resolveTheme(setting: ThemeSetting | null | undefined): ThemeTokens {
  const s = setting && PRESETS[setting.preset] ? setting : DEFAULT_THEME;
  const base = { ...PRESETS[s.preset].tokens };
  const dark = base.scheme === 'dark';
  if (isHex(s.tint) && !dark) {
    base.night = mix('#ffffff', s.tint, 0.06);
    base.night2 = mix('#ffffff', s.tint, 0.12);
    base.emerald = mix('#ffffff', s.tint, 0.16);
    base.emeraldDeep = mix('#ffffff', s.tint, 0.24);
    base.soft = mix('#ffffff', s.tint, 0.2);
    base.page = `linear-gradient(165deg, #ffffff 0%, ${mix('#ffffff', s.tint, 0.08)} 40%, ${mix('#ffffff', s.tint, 0.22)} 100%)`;
  }
  if (isHex(s.accent)) {
    base.gold = s.accent;
    base.goldHover = mix(s.accent, dark ? '#000000' : '#ffffff', 0.25);
    base.goldLight = dark ? readable(mix(s.accent, '#ffffff', 0.3), base.night, 4.5, '#ffffff') : readable(s.accent, base.night, 4.5, '#000000');
    base.goldDark = readable(s.accent, base.day, 4.5, dark ? '#000000' : '#000000');
  }
  // the button text (ink) must stay readable on the accent
  if (contrast(base.ink, base.gold) < 4.5) base.gold = readable(base.gold, base.ink, 4.5, '#ffffff');
  return base;
}

/** Writes the tokens to CSS variables on <html>. */
export function applyTheme(setting: ThemeSetting | null | undefined, el: HTMLElement = document.documentElement) {
  const t = resolveTheme(setting);
  const map: Record<string, string> = {
    '--t-night': t.night, '--t-night2': t.night2, '--t-on-night': t.onNight, '--t-day': t.day, '--t-ink': t.ink,
    '--t-gold': t.gold, '--t-gold-light': t.goldLight, '--t-gold-dark': t.goldDark, '--t-gold-hover': t.goldHover,
    '--t-champagne': t.champagne, '--t-emerald': t.emerald, '--t-emerald-deep': t.emeraldDeep, '--t-soft': t.soft, '--t-page': t.page,
  };
  for (const [k, v] of Object.entries(map)) el.style.setProperty(k, v);
  try {
    // lets index.html paint the right colours before the app loads next time
    localStorage.setItem('ai-theme-boot', JSON.stringify(map));
  } catch {
    /* private mode */
  }
  el.dataset.scheme = t.scheme;
  el.style.colorScheme = t.scheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.night);
  return t;
}

export function sanitizeTheme(v: unknown): ThemeSetting {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const preset = (typeof o.preset === 'string' && o.preset in PRESETS ? o.preset : DEFAULT_THEME.preset) as PresetId;
  return { preset, ...(isHex(o.accent) ? { accent: o.accent } : {}), ...(isHex(o.tint) ? { tint: o.tint } : {}) };
}
