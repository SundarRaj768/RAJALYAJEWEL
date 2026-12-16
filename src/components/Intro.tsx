import { useLayoutEffect, useRef } from 'react';
import { SkipForward } from 'lucide-react';
import { gsap } from '../animations/gsap';
import { useSiteSettings } from '../state/siteSettings';

interface Props {
  reducedMotion: boolean;
  /** called when the doors start to open: the showroom begins its dolly */
  onReveal: () => void;
  /** called when the intro has finished and can be removed */
  onDone: () => void;
}

/**
 * Cinematic entry (~3.6 s): the monogram draws itself, the name rises
 * through a mask, then the boutique doors swing open onto the showroom.
 */
export function Intro({ reducedMotion, onReveal, onDone }: Props) {
  const site = useSiteSettings();
  const root = useRef<HTMLDivElement>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const done = useRef(false);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    onReveal();
    onDone();
  };

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const ctx = gsap.context(() => {
      if (reducedMotion) {
        const tl = gsap.timeline({ onComplete: finish });
        tl.set('.intro-path', { strokeDashoffset: 0 })
          .call(onReveal, [], 0.6)
          .to(el, { autoAlpha: 0, duration: 0.4 }, 0.7);
        tlRef.current = tl;
        return;
      }
      gsap.set('.intro-path', { strokeDasharray: 1, strokeDashoffset: 1 });
      const tl = gsap.timeline({ onComplete: finish });
      tl.to('.intro-path', { strokeDashoffset: 0, duration: 1.1, ease: 'power2.inOut', stagger: 0.12 })
        .from('.intro-letter', { yPercent: 110, duration: 0.8, ease: 'expo.out', stagger: 0.03 }, 0.45)
        .from('.intro-tagline', { autoAlpha: 0, y: 10, duration: 0.6 }, 1.0)
        .to('.intro-brand', { autoAlpha: 0, y: -16, duration: 0.5, ease: 'power2.in' }, 1.65)
        .call(onReveal, [], 2.0)
        .to('.door-left', { rotateY: -82, duration: 1.4, ease: 'power3.inOut' }, 2.0)
        .to('.door-right', { rotateY: 82, duration: 1.4, ease: 'power3.inOut' }, 2.0)
        .to('.intro-doors', { autoAlpha: 0, duration: 0.5 }, 2.95)
        .to(el, { autoAlpha: 0, duration: 0.3 }, 3.3);
      tlRef.current = tl;
    }, el);
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const skip = () => {
    tlRef.current?.kill();
    finish();
  };

  const letters = site.name.split('');

  return (
    <div ref={root} className="fixed inset-0 z-[80] overflow-hidden" role="dialog" aria-label={`${site.name} introduction`} data-testid="intro">
      {/* boutique doors */}
      <div className="intro-doors absolute inset-0 flex [perspective:1800px]">
        <Door side="left" />
        <Door side="right" />
      </div>

      {/* brand card */}
      <div className="intro-brand absolute inset-0 grid place-items-center bg-night">
        <div className="flex flex-col items-center text-center">
          <svg viewBox="0 0 120 120" className="h-20 w-20" aria-hidden="true">
            <g fill="none" stroke="var(--t-gold)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path className="intro-path" pathLength={1} d="M60 8 L104 40 L60 112 L16 40 Z" />
              <path className="intro-path" pathLength={1} d="M16 40 L104 40" />
              <path className="intro-path" pathLength={1} d="M38 40 L60 8 L82 40 L60 112 L38 40" />
            </g>
          </svg>
          <p className="mt-6 overflow-hidden font-serif text-[clamp(36px,6vw,64px)] leading-none tracking-[0.04em] text-on-night" aria-label={site.name}>
            {letters.map((l, i) => (
              <span key={i} aria-hidden="true" className="intro-letter inline-block whitespace-pre">
                {l}
              </span>
            ))}
          </p>
          <p className="intro-tagline mt-4 text-[12px] tracking-[0.32em] text-champagne uppercase">{site.tagline}</p>
        </div>
      </div>

      <button
        type="button"
        onClick={skip}
        className="absolute right-5 bottom-5 z-10 flex min-h-11 items-center gap-2 rounded-full border border-on-night/25 bg-night/60 px-4 text-[12px] tracking-[0.18em] text-on-night uppercase backdrop-blur hover:border-gold"
      >
        Skip intro <SkipForward size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

function Door({ side }: { side: 'left' | 'right' }) {
  return (
    <div
      className={`door-${side} relative h-full w-1/2 bg-[linear-gradient(90deg,#E9DCCA,#F6EFE4_50%,#E2D3BE)] shadow-[inset_0_0_80px_rgba(80,60,30,0.25)]`}
      style={{ transformOrigin: side === 'left' ? 'left center' : 'right center' }}
    >
      <div className="absolute inset-[6%_10%] grid grid-rows-[1.6fr_1fr] gap-[5%]">
        <div className="rounded-t-[999px] border-2 border-gold/70 shadow-[inset_0_0_0_10px_rgba(245,239,230,0.6),inset_0_0_0_11px_rgba(197,160,89,0.45)]" />
        <div className="border-2 border-gold/70 shadow-[inset_0_0_0_10px_rgba(245,239,230,0.6),inset_0_0_0_11px_rgba(197,160,89,0.45)]" />
      </div>
      <div
        className={`absolute top-1/2 h-40 w-2.5 -translate-y-1/2 rounded-full bg-[linear-gradient(180deg,#7A5A24,#F2D58B,#C5A059,#7A5A24)] ${
          side === 'left' ? 'right-[4%]' : 'left-[4%]'
        }`}
      />
      <div className={`absolute inset-y-0 w-px bg-gold/60 ${side === 'left' ? 'right-0' : 'left-0'}`} />
    </div>
  );
}
