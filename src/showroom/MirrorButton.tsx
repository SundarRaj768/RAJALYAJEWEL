import { Sparkles } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useShowroom } from '../state/ShowroomContext';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { assetsVersion, subscribeAssets } from '../tryon/engine/assets';
import { mirrorPiece, openMirror } from './mirror';

/** "Magic mirror": turns the arch into a mirror with the front camera, wearing the piece on show. */
export function MirrorButton({ className = '', short = false }: { className?: string; short?: boolean }) {
  useSyncExternalStore(subscribeAssets, assetsVersion);
  const { wearId, category } = useShowroom();
  const reduced = usePrefersReducedMotion();
  return (
    <button type="button" data-testid="magic-mirror" onClick={() => openMirror(mirrorPiece(wearId, category), reduced)}
      className={`pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-gold/60 bg-night/80 px-4 text-[13px] font-medium text-on-night whitespace-nowrap hover:border-gold hover:text-gold-light ${className}`}>
      <Sparkles size={15} aria-hidden="true" /> {short ? 'Magic mirror' : 'Magic mirror · see it on you'}
    </button>
  );
}
