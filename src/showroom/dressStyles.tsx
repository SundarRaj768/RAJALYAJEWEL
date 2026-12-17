import { Children } from 'react';
import type { ReactNode } from 'react';
import { asset } from '../utils/format';

/*
  The look of the first screen: frosted glass cards over a soft, blurred showroom
  (the "Glass cards" style the owner chose). Layout and taps live in DressStage.
*/

/** Behind everything: the room, softly blurred, with warm colour washes. */
export function Backdrop() {
  return (
    <div className="absolute inset-0" aria-hidden="true">
      <img src={asset('images/showroom/wall.webp')} alt="" draggable={false} className="absolute inset-0 h-full w-full scale-110 object-cover blur-xl" fetchPriority="high" />
      <img src={asset('images/showroom/floor.webp')} alt="" draggable={false} className="absolute inset-0 h-full w-full scale-110 object-cover blur-xl" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_20%,rgba(255,214,226,0.75),transparent_45%),radial-gradient(circle_at_85%_30%,rgba(255,236,200,0.7),transparent_45%),radial-gradient(circle_at_50%_95%,rgba(236,220,255,0.55),transparent_50%)]" />
      <div className="absolute inset-0 bg-white/25" />
    </div>
  );
}

/** The glass frame she stands in. */
export const ARCH_CLASS = 'rounded-[34px] bg-white/40 ring-1 ring-white/80 shadow-[0_24px_60px_rgba(120,80,60,0.28)]';

/** A display lit up when its collection is chosen elsewhere on the page. */
const GLOW = 'bg-white/30 shadow-[0_0_0_2px_rgba(212,175,55,0.75),0_0_34px_rgba(212,175,55,0.45)]';

const LABEL = 'truncate text-[10px] font-medium uppercase tracking-[0.08em] text-ink/80 md:text-[12px] md:tracking-[0.2em]';

/** The column beside her: rings on the left, chains on the right. Cards lean towards her. */
export function Rail({ title, side, testId, glow = false, children }: { title: string; side: 'left' | 'right'; testId: string; glow?: boolean; children: ReactNode }) {
  return (
    <div className={`relative flex min-h-0 flex-col rounded-2xl transition-shadow duration-500 ${glow ? GLOW : ''}`} data-testid={testId} data-side={side} data-glow={glow || undefined}>
      <p className={`mb-1 text-center ${LABEL}`}>{title}</p>
      <div className="no-scrollbar grid min-h-0 flex-1 auto-rows-max grid-cols-1 justify-items-center gap-y-3 overflow-y-auto overflow-x-hidden px-1.5 py-3 [perspective:700px] md:px-2 lg:grid-cols-2 lg:gap-x-3">
        {Children.toArray(children).map((child, i) => (
          <div key={i} style={{ transform: side === 'left' ? 'rotateY(16deg)' : 'rotateY(-16deg)' }} className="transition-transform duration-500 hover:[transform:none]">{child}</div>
        ))}
      </div>
    </div>
  );
}

/** The rows below her: earrings and sets on the left, the rest on the right. */
export function Shelf({ title, testId, glow = false, children }: { title: string; testId: string; glow?: boolean; children: ReactNode }) {
  return (
    <div data-testid={testId} data-glow={glow || undefined} className={`min-w-0 rounded-2xl transition-shadow duration-500 ${glow ? GLOW : ''}`}>
      <p className={`mb-1 px-1 ${LABEL}`}>{title}</p>
      <div className="no-scrollbar flex gap-3 overflow-x-auto px-2 pb-3 pt-2 [perspective:600px] md:gap-4">
        {Children.toArray(children).map((child, i) => (
          <div key={i} className="shrink-0" style={{ transform: 'rotateX(12deg)' }}>{child}</div>
        ))}
      </div>
    </div>
  );
}

/** One piece on a glass card, with its price (and its name on larger screens). */
export function TileFrame({ name, price, on, children }: { name: string; price: string; on: boolean; children: ReactNode }) {
  return (
    <span className={`flex w-[64px] flex-col items-center rounded-2xl border p-1.5 backdrop-blur-sm md:w-[96px] md:p-2 ${on ? 'border-gold bg-white/80 shadow-[0_0_18px_rgba(212,175,55,0.5)]' : 'border-white/80 bg-white/45 shadow-[0_8px_20px_rgba(120,80,60,0.18)]'}`}>
      {children}
      <span className="mt-1 hidden w-full truncate text-center text-[10.5px] text-ink/85 md:block">{name}</span>
      <span className="text-center text-[9.5px] font-medium text-[#8a6a35] md:text-[11px]">{price}</span>
    </span>
  );
}

export const photoRing = (on: boolean) => (on ? 'border-gold' : 'border-white/90');

/** The glass bar along the bottom. */
export const BAR_CLASS = 'mx-2 mb-1 rounded-2xl border border-white/80 bg-white/55 text-ink backdrop-blur-md md:mx-[4vw]';
