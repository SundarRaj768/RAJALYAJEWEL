import { Children, useState } from 'react';
import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { asset, safeStorage } from '../utils/format';

/**
 * Three looks for the first screen, with the same layout and the same taps:
 * 1 Floating gallery, 2 Spotlight stage, 3 Glass cards.
 * The owner compares them with ?showroom=1|2|3 (which also shows a small picker on that device).
 */
export type DressStyle = 'gallery' | 'spotlight' | 'cards';
export const STYLES: { id: DressStyle; n: string; name: string }[] = [
  { id: 'gallery', n: '1', name: 'Floating gallery' },
  { id: 'spotlight', n: '2', name: 'Spotlight stage' },
  { id: 'cards', n: '3', name: 'Glass cards' },
];
const KEY = 'ai-showroom-style';
const PICKER = 'ai-showroom-picker';

export function useDressStyle() {
  const [state, setState] = useState(() => {
    const local = safeStorage('local');
    const asked = new URLSearchParams(window.location.search).get('showroom');
    const fromUrl = STYLES.find((s) => s.n === asked || s.id === asked)?.id;
    if (fromUrl) { local?.setItem(KEY, fromUrl); local?.setItem(PICKER, '1'); }
    const saved = local?.getItem(KEY);
    return {
      style: fromUrl ?? STYLES.find((s) => s.id === saved)?.id ?? 'gallery',
      picker: local?.getItem(PICKER) === '1',
    };
  });
  const set = (style: DressStyle) => {
    safeStorage('local')?.setItem(KEY, style);
    setState((s) => ({ ...s, style }));
  };
  return { ...state, set };
}

/** The owner's switch between the three looks (only on a device that opened a ?showroom= link). */
export function StylePicker({ value, onChange, dark }: { value: DressStyle; onChange: (s: DressStyle) => void; dark: boolean }) {
  return (
    <div role="radiogroup" aria-label="Showroom style" data-testid="style-picker"
      className={`absolute left-1/2 top-[70px] z-30 flex -translate-x-1/2 md:left-auto md:right-[4vw] md:top-24 md:translate-x-0 items-center gap-1 rounded-full border px-1.5 py-1 text-[11px] shadow-lg ${dark ? 'border-white/20 bg-black/60 text-[#f5e9d6]' : 'border-white/70 bg-white/80 text-ink'}`}>
      <span className="px-1 opacity-70">Style</span>
      {STYLES.map((s) => (
        <button key={s.id} type="button" role="radio" aria-checked={value === s.id} aria-label={s.name} title={s.name} data-testid={`style-pick-${s.n}`}
          onClick={() => onChange(s.id)}
          className={`grid h-7 w-7 place-items-center rounded-full font-medium ${value === s.id ? 'bg-gold text-night' : ''}`}>{s.n}</button>
      ))}
    </div>
  );
}

const isDark = (s: DressStyle) => s === 'spotlight';
export const darkStyle = isDark;

/** Behind everything: the room, treated for each look. */
export function Backdrop({ style }: { style: DressStyle }) {
  const room = (cls: string) => (
    <>
      <img src={asset('images/showroom/wall.webp')} alt="" aria-hidden="true" draggable={false} className={`absolute inset-0 h-full w-full object-cover ${cls}`} fetchPriority="high" />
      <img src={asset('images/showroom/floor.webp')} alt="" aria-hidden="true" draggable={false} className={`absolute inset-0 h-full w-full object-cover ${cls}`} />
    </>
  );
  if (style === 'spotlight') {
    return (
      // the header keeps the site's colour; the dark stage starts under it
      <div className="absolute inset-x-0 bottom-0 top-16 overflow-hidden bg-[#120d0b] md:top-20" aria-hidden="true">
        {room('opacity-[0.16] blur-[2px]')}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_100%,rgba(90,50,30,0.55),transparent_60%)]" />
        {/* the spotlight from above onto her */}
        <div className="absolute left-1/2 top-0 h-[92%] w-[min(90vw,760px)] -translate-x-1/2 bg-[linear-gradient(180deg,rgba(255,232,190,0.42),rgba(255,232,190,0.08)_70%,transparent)] blur-2xl [clip-path:polygon(38%_0,62%_0,100%_100%,0_100%)]" />
        <motion.div className="absolute left-1/2 top-0 h-[88%] w-[min(60vw,460px)] -translate-x-1/2 bg-[linear-gradient(180deg,rgba(255,240,210,0.35),transparent_80%)] blur-xl [clip-path:polygon(42%_0,58%_0,100%_100%,0_100%)]"
          animate={{ opacity: [0.75, 1, 0.75] }} transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }} />
      </div>
    );
  }
  if (style === 'cards') {
    return (
      <div className="absolute inset-0" aria-hidden="true">
        {room('scale-110 blur-xl')}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_20%,rgba(255,214,226,0.75),transparent_45%),radial-gradient(circle_at_85%_30%,rgba(255,236,200,0.7),transparent_45%),radial-gradient(circle_at_50%_95%,rgba(236,220,255,0.55),transparent_50%)]" />
        <div className="absolute inset-0 bg-white/25" />
      </div>
    );
  }
  return (
    <div className="absolute inset-0" aria-hidden="true">
      {room('scale-105 blur-[3px]')}
      <div className="absolute inset-0 bg-[#fff8f2]/50" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_45%,rgba(240,200,130,0.35),transparent_55%)]" />
    </div>
  );
}

/** Classes for the frame she stands in. */
export function archClass(style: DressStyle) {
  if (style === 'spotlight') return 'rounded-t-full bg-[#1d1410] ring-1 ring-[#e9c98a]/70 shadow-[0_0_90px_rgba(255,214,140,0.35)]';
  if (style === 'cards') return 'rounded-[34px] bg-white/40 ring-1 ring-white/80 shadow-[0_24px_60px_rgba(120,80,60,0.28)]';
  return 'rounded-t-full bg-[#f6ece2] ring-1 ring-[#d9b874] shadow-[0_0_0_6px_rgba(255,255,255,0.55),0_0_70px_rgba(230,190,120,0.55),0_30px_60px_rgba(80,50,20,0.2)]';
}

/** Something under her, so she stands in the room: a glow on the floor. */
export function ArchFloor({ style }: { style: DressStyle }) {
  if (style === 'cards') return null;
  return (
    <span aria-hidden="true" className={`pointer-events-none absolute -bottom-3 left-1/2 h-8 w-[130%] -translate-x-1/2 rounded-[50%] blur-md ${style === 'spotlight' ? 'bg-[radial-gradient(ellipse,rgba(255,220,160,0.55),transparent_70%)]' : 'bg-[radial-gradient(ellipse,rgba(214,170,90,0.45),transparent_70%)]'}`} />
  );
}

const labelClass = (style: DressStyle) =>
  style === 'spotlight' ? 'text-[#e9c98a]' : style === 'cards' ? 'text-ink/80' : 'text-[#8a6a35]';

/** The column beside her: rings on the left, chains on the right. */
export function Rail({ style, title, side, testId, children }: { style: DressStyle; title: string; side: 'left' | 'right'; testId: string; children: ReactNode }) {
  const items = Children.toArray(children);
  const n = Math.max(1, items.length - 1);
  return (
    <div className="relative flex min-h-0 flex-col" data-testid={testId} data-side={side}>
      <p className={`mb-1 truncate text-center text-[10px] font-medium uppercase tracking-[0.08em] md:text-[12px] md:tracking-[0.2em] ${labelClass(style)}`}>{title}</p>
      {style === 'gallery' && <span aria-hidden="true" className={`absolute bottom-2 top-7 w-px bg-gradient-to-b from-transparent via-[#d9b874] to-transparent ${side === 'left' ? 'right-0' : 'left-0'}`} />}
      <div className={`no-scrollbar grid min-h-0 flex-1 auto-rows-max grid-cols-1 justify-items-center overflow-y-auto overflow-x-hidden px-1.5 py-3 md:px-2 lg:grid-cols-2 ${style === 'cards' ? 'gap-y-3 [perspective:700px] lg:gap-x-3' : 'gap-y-5 lg:gap-x-2'}`}>
        {items.map((child, i) => {
          // on the stage the pieces stand on an arc that curves towards her
          const arc = style === 'spotlight' ? Math.sin((i / n) * Math.PI) * 8 * (side === 'left' ? 1 : -1) : 0;
          const tilt = style === 'cards' ? (side === 'left' ? 'rotateY(16deg)' : 'rotateY(-16deg)') : undefined;
          return <div key={i} style={{ transform: tilt ?? (arc ? `translateX(${arc}px)` : undefined) }} className="transition-transform duration-500 hover:[transform:none]">{child}</div>;
        })}
      </div>
    </div>
  );
}

/** The rows below her: earrings and sets on the left, the rest on the right. */
export function Shelf({ style, title, testId, children }: { style: DressStyle; title: string; testId: string; children: ReactNode }) {
  return (
    <div data-testid={testId} className="min-w-0">
      <p className={`mb-1 truncate px-1 text-[10px] font-medium uppercase tracking-[0.08em] md:text-[12px] md:tracking-[0.2em] ${labelClass(style)}`}>{title}</p>
      <div className={`no-scrollbar flex gap-3 overflow-x-auto px-2 pb-3 pt-2 md:gap-4 ${style === 'cards' ? '[perspective:600px]' : ''}`}>
        {Children.toArray(children).map((child, i) => (
          <div key={i} className="shrink-0" style={style === 'cards' ? { transform: 'rotateX(12deg)' } : undefined}>{child}</div>
        ))}
      </div>
      {style === 'gallery' && <span aria-hidden="true" className="block h-px bg-gradient-to-r from-transparent via-[#d9b874] to-transparent" />}
    </div>
  );
}

/** How one piece is presented in each look. `inner` is the round photo; the button wraps all of it. */
export function TileFrame({ style, index, name, price, on, size, children }: { style: DressStyle; index: number; name: string; price: string; on: boolean; size: 'sm' | 'md'; children: ReactNode }) {
  if (style === 'cards') {
    return (
      <span className={`flex w-[64px] flex-col items-center rounded-2xl border p-1.5 backdrop-blur-sm md:w-[96px] md:p-2 ${on ? 'border-gold bg-white/80 shadow-[0_0_18px_rgba(212,175,55,0.5)]' : 'border-white/80 bg-white/45 shadow-[0_8px_20px_rgba(120,80,60,0.18)]'}`}>
        {children}
        <span className="mt-1 hidden w-full truncate text-center text-[10.5px] text-ink/85 md:block">{name}</span>
        <span className="text-center text-[9.5px] font-medium text-[#8a6a35] md:text-[11px]">{price}</span>
      </span>
    );
  }
  if (style === 'spotlight') {
    return (
      <span className="relative flex flex-col items-center">
        {children}
        {/* a lit pedestal */}
        <span aria-hidden="true" className={`-mt-1 block h-3 rounded-[50%] bg-[linear-gradient(180deg,#f7e7c8,#9b7a45)] shadow-[0_6px_14px_rgba(255,210,140,0.45)] ${size === 'sm' ? 'w-[46px] md:w-[56px]' : 'w-[42px] md:w-[52px]'} ${on ? 'shadow-[0_0_22px_rgba(255,214,140,0.9)]' : ''}`} />
        <span className="mt-1 hidden w-[80px] truncate text-center text-[10.5px] text-[#f5e9d6]/85 md:block">{name}</span>
      </span>
    );
  }
  return (
    <motion.span className="relative flex flex-col items-center" animate={{ y: [0, -4, 0] }} transition={{ duration: 3.2 + (index % 4) * 0.35, repeat: Infinity, ease: 'easeInOut', delay: (index % 5) * 0.3 }}>
      {children}
      {/* the glow it floats over */}
      <span aria-hidden="true" className={`mt-1 block h-2 w-[70%] rounded-[50%] blur-[2px] ${on ? 'bg-[radial-gradient(ellipse,rgba(212,175,55,0.9),transparent_70%)]' : 'bg-[radial-gradient(ellipse,rgba(160,120,60,0.45),transparent_70%)]'}`} />
      <span className="hidden w-[80px] truncate text-center text-[10.5px] text-ink/75 md:block">{name}</span>
    </motion.span>
  );
}

/** Ring of the round photo in each look. */
export function photoRing(style: DressStyle, on: boolean) {
  if (style === 'spotlight') return on ? 'border-[#f3d79b] shadow-[0_0_20px_rgba(255,214,140,0.85)]' : 'border-[#e9c98a]/60 shadow-[0_6px_16px_rgba(0,0,0,0.5)]';
  if (style === 'cards') return on ? 'border-gold' : 'border-white/90';
  return on ? 'border-gold shadow-[0_0_18px_rgba(212,175,55,0.8)]' : 'border-white shadow-[0_10px_22px_rgba(120,80,40,0.25)]';
}

/** The bar along the bottom. */
export function barClass(style: DressStyle) {
  if (style === 'spotlight') return 'bg-black/70 text-[#f5e9d6] [&_.bar-btn]:border-white/30 [&_.bar-btn]:text-[#f5e9d6]';
  if (style === 'cards') return 'mx-2 mb-1 rounded-2xl border border-white/80 bg-white/55 text-ink backdrop-blur-md md:mx-[4vw]';
  return 'bg-white/75 text-ink backdrop-blur-sm';
}
