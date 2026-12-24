import { useLayoutEffect, type RefObject } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * Product cards rise into place as the customer scrolls: each row comes up together, one card a moment
 * after the other. Only opacity and transform change, so the cards stay in the page and can always be
 * tapped; with "reduce motion" on nothing moves. `key` changes when the list does (filter, sort, search).
 */
export function useCardReveal(list: RefObject<HTMLElement | null>, key: string, reduced: boolean) {
  useLayoutEffect(() => {
    const el = list.current;
    if (!el || reduced) return;
    const ctx = gsap.context(() => {
      const items = Array.from(el.children) as HTMLElement[];
      if (!items.length) return;
      gsap.set(items, { opacity: 0, y: 44, scale: 0.95, rotationX: 10, transformPerspective: 900, transformOrigin: '50% 0%' });
      ScrollTrigger.batch(items, {
        start: 'top 94%',
        once: true,
        interval: 0.08,
        onEnter: (batch) => {
          gsap.to(batch, {
            opacity: 1, y: 0, scale: 1, rotationX: 0,
            duration: 0.75, ease: 'power3.out', stagger: 0.09, overwrite: true,
            clearProps: 'transform,opacity',
          });
        },
      });
    }, el);
    // photos and the banner above can change the page height after the first paint
    const t = window.setTimeout(() => ScrollTrigger.refresh(), 700);
    return () => { window.clearTimeout(t); ctx.revert(); };
  }, [list, key, reduced]);
}
