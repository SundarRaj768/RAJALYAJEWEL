import { ScanFace } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { assetsVersion, subscribeAssets } from './engine/assets';
import { canTryOn, openTryOn } from './route';
import { TRYON } from '../config/features';

/** "Try on" entry point; shown only for pieces with a real try-on asset (or with no product, for the general entry). */
export function TryOnButton({ productId, className = '', label = 'Virtual Try-On', compact = false, onOpen }: {
  productId?: string; className?: string; label?: string; compact?: boolean; onOpen?: () => void;
}) {
  useSyncExternalStore(subscribeAssets, assetsVersion);
  if (!TRYON) return null;
  if (productId && !canTryOn(productId)) return null;
  return (
    <button type="button" onClick={() => { onOpen?.(); openTryOn(productId); }} data-testid={productId ? `try-on-${productId}` : 'try-on-open'}
      aria-label={compact ? `${label}${productId ? '' : ''}` : undefined} title={compact ? label : undefined}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full text-[13px] font-medium ${className}`}>
      <ScanFace size={16} aria-hidden="true" />{!compact && label}
    </button>
  );
}
