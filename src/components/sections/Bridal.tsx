import { ArrowRight } from 'lucide-react';
import { TRYON } from '../../config/features';
import { useRef } from 'react';
import { productsFor } from '../../data/catalog';
import { useShowroom } from '../../state/ShowroomContext';
import { useScrollEffects } from '../../animations/useScrollEffects';
import { usePrefersReducedMotion } from '../../hooks/useMediaQuery';
import { asset, formatPrice } from '../../utils/format';

/** Editorial bridal story: large imagery, mask reveals and parallax. */
export function Bridal() {
  const section = useRef<HTMLElement>(null);
  const reduced = usePrefersReducedMotion();
  const { visitCategory, openDetail } = useShowroom();
  useScrollEffects(section, reduced);
  const sets = productsFor('bridal');

  return (
    <section ref={section} id="bridal" className="relative overflow-hidden bg-night py-20 text-on-night md:py-32">
      <div className="mx-auto grid max-w-[1400px] gap-12 px-5 md:grid-cols-12 md:px-10">
        <div className="md:col-span-5 md:pt-24">
          <p className="eyebrow" data-reveal>The bridal edit</p>
          <h2 data-words className="mt-3 font-serif text-[clamp(46px,6vw,96px)] leading-[0.95]">
            For the morning of the muhurtham
          </h2>
          <p data-reveal="0.1" className="mt-6 max-w-[42ch] text-[16px] leading-relaxed text-on-night/75">
            Temple harams, chokers and jhumkas made to be worn together, and handed down after. Each set can be adjusted to your
            saree, your neckline and your family’s traditions.
          </p>
          <button type="button" data-reveal="0.2" onClick={() => visitCategory('bridal')} className="btn-gold mt-8 min-h-12 px-7">
            {TRYON ? 'See bridal sets in the showroom' : 'Shop bridal sets'} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="relative md:col-span-7">
          <figure data-mask="up" className="overflow-hidden rounded-[32px]">
            <img
              src={asset('images/editorial/bridal-hero.webp')}
              alt="Model in an emerald bridal saree wearing the Maharani emerald choker, layered haram and jhumkas"
              loading="lazy"
              className="aspect-[4/5] w-full object-cover"
            />
          </figure>
          <figure data-parallax="18" className="absolute -bottom-10 -left-6 hidden w-[44%] overflow-hidden rounded-[24px] border-4 border-ink md:block">
            <div data-mask="left">
              <img src={asset('images/editorial/bridal-detail-a.webp')} alt="Gajalakshmi temple necklace with kemp stones and a pearl fringe, worn with a maroon silk saree" loading="lazy" className="aspect-[7/5] w-full object-cover" />
            </div>
          </figure>
        </div>
      </div>

      <div className="mx-auto mt-24 grid max-w-[1400px] gap-10 px-5 md:mt-36 md:grid-cols-12 md:px-10">
        <figure data-mask="right" className="overflow-hidden rounded-[28px] md:col-span-6 md:col-start-2">
          <img src={asset('images/editorial/bridal-detail-b.webp')} alt="Lakshmi temple necklace with green stones and pearls, worn with an emerald silk saree" loading="lazy" className="aspect-[7/5] w-full object-cover" />
        </figure>
        <div className="flex flex-col justify-end md:col-span-4">
          <blockquote data-reveal className="font-serif text-[clamp(26px,2.6vw,38px)] leading-[1.15] text-champagne italic">
            “A bridal set is the first heirloom of a new home.”
          </blockquote>
          <ul className="mt-8 divide-y divide-on-night/12 border-y border-on-night/12" data-reveal="0.1">
            {sets.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => openDetail(p.id)} className="group flex min-h-14 w-full items-center justify-between gap-4 py-3 text-left">
                  <span className="font-serif text-[20px] group-hover:text-gold-light">{p.name}</span>
                  <span className="text-[14px] text-on-night/70">{formatPrice(p.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
