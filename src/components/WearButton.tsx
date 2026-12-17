import { Sparkles } from 'lucide-react';
import { useShowroom } from '../state/ShowroomContext';
import { useLook } from '../state/lookStore';
import type { Product } from '../types';
import { useTryOnAssetsVersion, wearMode } from '../showroom/wear';

/** Puts the piece on the showroom model and moves the camera to her (a styling preview, not a try-on). */
export function WearButton({ product, className = '' }: { product: Product; className?: string }) {
  const { wearId, setWearId } = useShowroom();
  const select = useLook((s) => s.select);
  const worn = useLook((s) => Object.values(s.look).includes(product.id));
  useTryOnAssetsVersion();
  if (!wearMode(product)) return null;
  const on = wearId === product.id;
  return (
    <button
      type="button"
      onClick={() => {
        if (on) return setWearId(null);
        if (product.overlay) select(product);
        setWearId(product.id);
        if (window.matchMedia('(max-width: 899px)').matches) document.getElementById('showroom')?.scrollIntoView({ behavior: 'smooth' });
      }}
      aria-pressed={on}
      className={`flex min-h-11 items-center justify-center gap-2 rounded-full border px-4 text-[13px] font-medium transition-colors duration-300 ${
        on ? 'border-gold bg-gold/15 text-gold-light' : 'border-on-night/30 text-on-night hover:border-gold hover:text-gold-light'
      } ${className}`}
    >
      <Sparkles size={15} strokeWidth={1.7} aria-hidden="true" />
      {on ? 'Back to the display' : worn ? 'Show her wearing it' : 'See it on the model'}
    </button>
  );
}
