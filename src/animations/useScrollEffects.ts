import type { RefObject } from 'react';
import { gsap, useGsap } from './gsap';

/**
 * Wires the declarative scroll effects inside `scope`:
 *  - [data-reveal]       fade and rise into view
 *  - [data-words]        staggered word-by-word heading reveal
 *  - [data-mask]         image mask (clip-path) reveal
 *  - [data-parallax="n"] gentle vertical parallax, n = strength in %
 * With reduced motion everything is simply shown.
 */
export function useScrollEffects(scope: RefObject<HTMLElement | null>, reduced: boolean) {
  useGsap(
    scope,
    () => {
      const root = scope.current!;
      const q = <T extends Element>(sel: string) => Array.from(root.querySelectorAll<T & HTMLElement>(sel));
      if (reduced) return;

      q('[data-words]').forEach((el) => {
        if (!el.dataset.split) {
          const words = (el.textContent ?? '').trim().split(/\s+/);
          el.setAttribute('aria-label', el.textContent ?? '');
          el.innerHTML = words
            .map((w) => `<span class="inline-block overflow-hidden align-bottom" aria-hidden="true"><span class="word inline-block">${w}</span></span>`)
            .join(' ');
          el.dataset.split = '1';
        }
        gsap.from(el.querySelectorAll('.word'), {
          yPercent: 105,
          duration: 1,
          ease: 'expo.out',
          stagger: 0.06,
          scrollTrigger: { trigger: el, start: 'top 85%' },
        });
      });

      q('[data-reveal]').forEach((el) => {
        gsap.from(el, {
          autoAlpha: 0,
          y: 36,
          duration: 1,
          ease: 'power3.out',
          delay: Number(el.dataset.reveal) || 0,
          scrollTrigger: { trigger: el, start: 'top 88%' },
        });
      });

      q('[data-mask]').forEach((el) => {
        const dir = el.dataset.mask || 'up';
        const from = dir === 'left' ? 'inset(0 100% 0 0)' : dir === 'right' ? 'inset(0 0 0 100%)' : 'inset(100% 0 0 0)';
        gsap.fromTo(
          el,
          { clipPath: from },
          { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.4, ease: 'expo.inOut', scrollTrigger: { trigger: el, start: 'top 82%' } },
        );
        const img = el.querySelector('img');
        if (img) gsap.fromTo(img, { scale: 1.25 }, { scale: 1, duration: 1.8, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 82%' } });
      });

      q('[data-parallax]').forEach((el) => {
        const n = Number(el.dataset.parallax) || 10;
        gsap.fromTo(el, { yPercent: -n / 2 }, { yPercent: n / 2, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true } });
      });
    },
    [reduced],
  );
}
