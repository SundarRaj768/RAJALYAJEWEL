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

const INTRO_KEY = 'ai-intro-seen';

// Development-only placement tool: removed from production builds.
const PlacementTool = import.meta.env.DEV ? lazy(() => import('./devtools/PlacementTool')) : null;
const showTool = () => import.meta.env.DEV && new URLSearchParams(window.location.search).has('placement');

function introAlreadySeen() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('intro')) return false;
  if (params.has('skipintro')) return true;
  // the owner can switch the intro animation off (Showroom settings)
  if (!useSiteSettings.getState().introEnabled) return true;
  if (window.location.hash.startsWith('#/product/')) return true;
  return safeStorage('session')?.getItem(INTRO_KEY) === '1';
}

export default function App() {
  const reduced = usePrefersReducedMotion();
  // re-render the site when the live catalogue arrives or changes
  useCatalogueVersion();
  useEffect(() => {
    void refreshCatalogue();
    return backendMode === 'demo' ? watchDemoChanges() : undefined;
  }, []);
  const [showIntro, setShowIntro] = useState(() => !introAlreadySeen());
  const [revealed, setRevealed] = useState(() => !showIntro);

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
