import { useRef } from 'react';
import { useScrollEffects } from '../../animations/useScrollEffects';
import { usePrefersReducedMotion } from '../../hooks/useMediaQuery';
import { asset } from '../../utils/format';
import { useSiteSettings } from '../../state/siteSettings';

const STEPS = [
  { n: '01', title: 'Drawn by hand', text: 'Every design begins as a pencil study at our bench, sized to the person who will wear it.' },
  { n: '02', title: 'Stones chosen one by one', text: 'We sort each stone for colour and light before it is set, so a pair truly matches.' },
  { n: '03', title: 'Finished slowly', text: 'Polishing, engraving and setting are done in small batches by the same pair of hands.' },
];

export function OurStory() {
  const site = useSiteSettings();
  const section = useRef<HTMLElement>(null);
  const reduced = usePrefersReducedMotion();
  useScrollEffects(section, reduced);

  return (
    <section ref={section} id="story" className="relative overflow-hidden bg-soft/40 py-20 md:py-32">
      <div className="mx-auto max-w-[1400px] px-5 md:px-10">
        <div className="grid gap-12 md:grid-cols-12">
          <div className="md:col-span-5">
            <p className="eyebrow-dark" data-reveal>Our story</p>
            <h2 data-words className="mt-3 font-serif text-[clamp(40px,5vw,76px)] leading-[1] text-ink">
              {site.content['story.title'] || 'A small atelier with a long memory'}
            </h2>
            <p data-reveal="0.1" className="mt-6 max-w-[44ch] whitespace-pre-line text-[16px] leading-relaxed text-ink/75">
              {site.content['story.body'] ||
                `${site.name} is an independent jewellery house. We make a few pieces at a time, in gold, with stones we have held in our own hands, and we know most of our customers by name.`}
            </p>
          </div>
          <div className="relative md:col-span-7">
            <figure data-mask="up" className="overflow-hidden rounded-[30px]">
              <img src={asset('images/editorial/story-sketch.webp')} alt="Pencil study of a haram on the workbench" loading="lazy" className="aspect-[7/5] w-full object-cover" />
            </figure>
          </div>
        </div>

        <div className="mt-20 grid gap-8 md:grid-cols-12">
          <figure data-parallax="14" className="overflow-hidden rounded-[26px] md:col-span-5">
            <div data-mask="left">
              <img src={asset('images/editorial/story-gems.webp')} alt="Rani kundan choker with a ruby centre and pearl drops" loading="lazy" className="aspect-[7/5] w-full object-cover" />
            </div>
          </figure>
          <ol className="grid gap-8 self-center md:col-span-6 md:col-start-7">
            {STEPS.map((s, i) => (
              <li key={s.n} data-reveal={i * 0.1} className="grid grid-cols-[56px_1fr] gap-4 border-t border-ink/15 pt-6">
                <span className="font-serif text-[22px] text-gold-dark">{s.n}</span>
                <div>
                  <h3 className="font-serif text-[26px] text-ink">{s.title}</h3>
                  <p className="mt-1 text-[15px] leading-relaxed text-ink/70">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <figure data-mask="right" className="mt-20 overflow-hidden rounded-[30px]">
          <img src={asset('images/editorial/story-finish.webp')} alt="Malli ruby vine necklace with a single pearl drop on ivory silk" loading="lazy" className="aspect-[21/9] w-full object-cover" />
        </figure>
      </div>
    </section>
  );
}
