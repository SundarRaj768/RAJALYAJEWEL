import { Suspense, lazy, useEffect, useState } from 'react';
import { TryOnInvite } from '../tryon/TryOnInvite';
import { Showroom } from '../showroom/Showroom';
import { ShopGrid } from '../shop/ShopGrid';
import { TRYON } from '../config/features';

// Below-the-fold sections are split out so the showroom paints first.
const Studio = lazy(() => import('../studio/Studio').then((m) => ({ default: m.Studio })));
const Collections = lazy(() => import('../components/sections/Collections').then((m) => ({ default: m.Collections })));
const Signature = lazy(() => import('../components/sections/Signature').then((m) => ({ default: m.Signature })));
const Bridal = lazy(() => import('../components/sections/Bridal').then((m) => ({ default: m.Bridal })));
const NewArrivals = lazy(() => import('../components/sections/NewArrivals').then((m) => ({ default: m.NewArrivals })));
const OurStory = lazy(() => import('../components/sections/OurStory').then((m) => ({ default: m.OurStory })));

/**
 * The sections below the showroom load on the visitor's first interaction
 * (scroll, touch, key, or a link to one of them), so the first screen is not
 * slowed by code nobody has asked for yet.
 */
function useBelowFold() {
  const [ready, setReady] = useState(() => window.location.hash.length > 1 && !window.location.hash.startsWith('#/'));
  useEffect(() => {
    if (ready) return;
    const go = () => setReady(true);
    const opts = { once: true, passive: true } as const;
    window.addEventListener('scroll', go, opts);
    window.addEventListener('wheel', go, opts);
    window.addEventListener('touchstart', go, opts);
    window.addEventListener('keydown', go, opts);
    window.addEventListener('pointerdown', go, opts);
    window.addEventListener('hashchange', go, opts);
    window.addEventListener('load-sections', go, opts);
    return () => {
      for (const e of ['scroll', 'wheel', 'touchstart', 'keydown', 'pointerdown', 'hashchange', 'load-sections']) window.removeEventListener(e, go);
    };
  }, [ready]);
  // after mounting, honour a pending #section link
  useEffect(() => {
    if (!ready) return;
    const id = window.location.hash.slice(1);
    if (!id || id.startsWith('/')) return;
    const t = window.setTimeout(() => document.getElementById(id)?.scrollIntoView(), 120);
    return () => window.clearTimeout(t);
  }, [ready]);
  return ready;
}

export function HomePage({ revealed }: { revealed: boolean }) {
  // the shop is product-first: the products are the whole page (the editorial sections belong to the showroom)
  if (!TRYON) return <><div id="top" /><ShopGrid /></>;
  return <ShowroomHome revealed={revealed} />;
}

function ShowroomHome({ revealed }: { revealed: boolean }) {
  const ready = useBelowFold();
  return (
    <>
      <div id="top" />
      {TRYON ? <Showroom revealed={revealed} /> : <ShopGrid />}
      {!ready && <div className="min-h-[100svh] bg-night" aria-hidden="true" />}
      {ready && <Suspense fallback={<div className="min-h-[100svh] bg-night" aria-hidden="true" />}>
        {TRYON && <><Studio /><TryOnInvite /></>}
        <Collections />
        <Signature />
        <Bridal />
        <NewArrivals />
        <OurStory />
      </Suspense>}
    </>
  );
}
