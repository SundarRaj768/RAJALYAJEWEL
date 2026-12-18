import { ArrowUpRight } from 'lucide-react';
import { TRYON } from '../../config/features';
import { useRef } from 'react';
import { categories, productsFor } from '../../data/catalog';
import { useShowroom } from '../../state/ShowroomContext';
import { gsap, useGsap } from '../../animations/gsap';
import { useScrollEffects } from '../../animations/useScrollEffects';
import { useIsMobile, usePrefersReducedMotion } from '../../hooks/useMediaQuery';
import { asset } from '../../utils/format';

/** Horizontal gallery of collections. Pinned scroll on desktop, swipe on touch screens. */
export function Collections() {
  const section = useRef<HTMLElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const reduced = usePrefersReducedMotion();
  const mobile = useIsMobile();
  const { visitCategory } = useShowroom();
  useScrollEffects(section, reduced);

  useGsap(
    section,
    () => {
      if (mobile || reduced || !track.current) return;
      const el = track.current;
      const distance = () => Math.max(0, el.scrollWidth - window.innerWidth + 80);
      gsap.to(el, {
        x: () => -distance(),
        ease: 'none',
        scrollTrigger: {
          trigger: section.current,
          start: 'top top',
          end: () => `+=${distance()}`,
          pin: true,
          scrub: 0.6,
          invalidateOnRefresh: true,
        },
      });
    },
    [mobile, reduced],
  );

  return (
    <section ref={section} id="collections" className="relative overflow-hidden bg-day py-20 md:flex md:h-[100svh] md:flex-col md:justify-center md:pt-20 md:pb-6">
      <div className="mx-auto w-full max-w-[1400px] px-5 md:px-10">
        <p className="eyebrow-dark" data-reveal>Explore collections</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <h2 data-words className="max-w-[16ch] font-serif text-[clamp(40px,5vw,72px)] leading-[1] text-ink">
            Seven rooms of the atelier
          </h2>
          <p data-reveal="0.1" className="max-w-[38ch] text-[15px] leading-relaxed text-ink/70">
            {mobile ? 'Swipe through each collection.' : 'Scroll to move through each collection.'} {TRYON ? 'Choose one to step back into the showroom with it in focus.' : 'Choose one to see its pieces.'}
          </p>
        </div>
      </div>
      <ul
        ref={track}
        className={`mt-8 flex gap-5 px-5 md:gap-8 md:px-10 ${mobile || reduced ? 'no-scrollbar snap-x snap-mandatory overflow-x-auto pb-2' : 'w-max'}`}
        aria-label="Collections"
      >
        {categories.map((c, i) => (
          <li key={c.id} className="w-[78vw] max-w-[380px] shrink-0 snap-center md:w-[min(26vw,46svh)] md:max-w-[380px]">
            <button type="button" onClick={() => visitCategory(c.id)} className="group block w-full text-left" aria-label={TRYON ? `View ${c.name} in the showroom` : `Shop ${c.name}`}>
              <div className="relative overflow-hidden rounded-[26px]">
                <img
                  src={asset(`images/editorial/collection-${c.id}.webp`)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="aspect-[4/5] w-full object-cover transition-transform duration-[1200ms] ease-out group-hover:scale-[1.05]"
                />
                <span className="absolute top-5 left-5 font-serif text-[15px] text-on-night/90 mix-blend-difference">0{i + 1}</span>
                <span className="absolute right-5 bottom-5 grid h-12 w-12 place-items-center rounded-full bg-day/90 text-ink transition-transform duration-500 group-hover:rotate-45">
                  <ArrowUpRight size={18} />
                </span>
              </div>
              <div className="mt-4 flex items-baseline justify-between gap-3">
                <h3 className="font-serif text-[28px] text-ink">{c.name}</h3>
                <span className="text-[13px] text-ink/75">{productsFor(c.id).length} pieces</span>
              </div>
              <p className="text-[14px] text-ink/65">{c.tagline}</p>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
