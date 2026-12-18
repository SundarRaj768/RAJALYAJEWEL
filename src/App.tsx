import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { StoreProvider } from './state/StoreContext';
import { ShowroomProvider } from './state/ShowroomContext';
import { MainLayout } from './layouts/MainLayout';
import { HomePage } from './pages/HomePage';
import { Intro } from './components/Intro';
import { usePrefersReducedMotion } from './hooks/useMediaQuery';
import { ScrollTrigger } from './animations/gsap';
import { safeStorage } from './utils/format';
import { refreshCatalogue, watchDemoChanges } from './data/live';
import { useCatalogueVersion } from './data/useCatalogue';
import { backendMode } from './api';
import { useSiteSettings } from './state/siteSettings';
import { closeTryOn, isTryOn, preloadTryOnAssets, tryOnParams } from './tryon/route';
import { TRYON } from './config/features';

const INTRO_KEY = 'ai-intro-seen';
// Virtual Try-On: its own bundle; the AI models load only when the shopper starts it
const TryOn = lazy(() => import('./tryon/TryOn'));

// Development-only placement tool: removed from production builds.
const PlacementTool = import.meta.env.DEV ? lazy(() => import('./devtools/PlacementTool')) : null;
const showTool = () => import.meta.env.DEV && new URLSearchParams(window.location.search).has('placement');

function introAlreadySeen() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('intro')) return false;
  if (params.has('skipintro')) return true;
  // the door animation belongs to the showroom; the product-first shop opens straight on the products
  if (!TRYON) return true;
  // the owner can switch the intro animation off (Showroom settings)
  if (!useSiteSettings.getState().introEnabled) return true;
  if (window.location.hash.startsWith('#/product/') || isTryOn()) return true;
  // opened from the Home Screen app icon: the doors open every launch (an app keeps its session between launches)
  if (appLaunch()) return false;
  return safeStorage('session')?.getItem(INTRO_KEY) === '1';
}

/** The installed app starts at /?source=app (manifest start_url), at the showroom. */
const appLaunch = () => new URLSearchParams(window.location.search).get('source') === 'app' && ['', '#', '#/'].includes(window.location.hash);

export default function App() {
  const reduced = usePrefersReducedMotion();
  // re-render the site when the live catalogue arrives or changes
  useCatalogueVersion();
  useEffect(() => {
    void refreshCatalogue();
    return backendMode === 'demo' ? watchDemoChanges() : undefined;
  }, []);
  const [showIntro, setShowIntro] = useState(() => !introAlreadySeen());
  // once read, drop ?source=app so a reload inside the app does not replay the doors
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.get('source') === 'app') { u.searchParams.delete('source'); window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash); }
  }, []);
  const [revealed, setRevealed] = useState(() => !showIntro);
  const [tryOn, setTryOn] = useState(() => TRYON && isTryOn());
  useEffect(() => { if (TRYON) preloadTryOnAssets(); }, []);
  useEffect(() => {
    const on = () => setTryOn(TRYON && isTryOn());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const onReveal = useCallback(() => setRevealed(true), []);
  const onDone = useCallback(() => {
    safeStorage('session')?.setItem(INTRO_KEY, '1');
    setShowIntro(false);
  }, []);

  // remove the static splash from index.html once React has painted
  useEffect(() => {
    const splash = document.getElementById('splash');
    if (!splash) return;
    requestAnimationFrame(() => splash.classList.add('gone'));
    const t = window.setTimeout(() => splash.remove(), 700);
    return () => window.clearTimeout(t);
  }, []);

  // keep the page still while the intro plays
  useEffect(() => {
    document.documentElement.style.overflow = showIntro ? 'hidden' : '';
    if (!showIntro) ScrollTrigger.refresh();
  }, [showIntro]);

  return (
    <StoreProvider>
      <ShowroomProvider>
        <MainLayout chromeVisible={revealed}>
          <HomePage revealed={revealed} />
        </MainLayout>
        {tryOn && (
          <Suspense fallback={<div className="fixed inset-0 z-[90] grid place-items-center bg-[#14100d] text-white">Opening try-on…</div>}>
            <TryOn key={window.location.hash} {...tryOnParams()} onClose={closeTryOn} />
          </Suspense>
        )}
        {showIntro && !showTool() && <Intro reducedMotion={reduced} onReveal={onReveal} onDone={onDone} />}
        {PlacementTool && showTool() && (
          <Suspense fallback={null}>
            <PlacementTool />
          </Suspense>
        )}
      </ShowroomProvider>
    </StoreProvider>
  );
}
