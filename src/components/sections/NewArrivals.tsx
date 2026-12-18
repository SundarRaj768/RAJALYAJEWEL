import { useRef } from 'react';
import { TRYON } from '../../config/features';
import { newArrivals } from '../../data/catalog';
import { useShowroom } from '../../state/ShowroomContext';
import { useScrollEffects } from '../../animations/useScrollEffects';
import { usePrefersReducedMotion } from '../../hooks/useMediaQuery';
import { ProductCard } from '../ProductCard';

export function NewArrivals() {
  const section = useRef<HTMLElement>(null);
  const reduced = usePrefersReducedMotion();
  const { visitCategory } = useShowroom();
  useScrollEffects(section, reduced);

  return (
    <section ref={section} id="new-arrivals" className="bg-day py-20 md:py-28">
      <div className="mx-auto max-w-[1400px] px-5 md:px-10">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="eyebrow-dark" data-reveal>New arrivals</p>
            <h2 data-words className="mt-2 font-serif text-[clamp(40px,5vw,72px)] leading-[1] text-ink">
              Fresh from the bench
            </h2>
          </div>
          <button
            type="button"
            data-reveal="0.1"
            onClick={() => visitCategory('new-arrivals')}
            className="min-h-11 rounded-full border border-ink/25 px-6 text-[13px] font-medium text-ink hover:border-gold"
          >
            {TRYON ? 'View in the showroom' : 'View all'}
          </button>
        </div>
        <ul className="mt-12 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {newArrivals.slice(0, 6).map((p, i) => (
            <li key={p.id} data-reveal={(i % 3) * 0.08}>
              <ProductCard product={p} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
