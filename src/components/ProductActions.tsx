import { Heart, ShoppingBag } from 'lucide-react';
import type { RefObject } from 'react';
import { useStore } from '../state/StoreContext';
import { useShowroom } from '../state/ShowroomContext';
import type { Product } from '../types';

interface Props {
  product: Product;
  /** image the "fly to bag" animation starts from */
  imageRef?: RefObject<HTMLElement | null>;
  compact?: boolean;
  tone?: 'dark' | 'light';
  showDetails?: boolean;
}

export function FavouriteButton({ product, tone = 'dark', className = '' }: { product: Product; tone?: 'dark' | 'light'; className?: string }) {
  const { isFavourite, toggleFavourite } = useStore();
  const on = isFavourite(product.id);
  return (
    <button
      type="button"
      onClick={() => toggleFavourite(product.id)}
      aria-pressed={on}
      aria-label={on ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border transition-colors duration-300 ${
        tone === 'dark' ? 'border-on-night/25 text-on-night hover:border-gold' : 'border-ink/20 text-ink hover:border-gold'
      } ${className}`}
    >
      <Heart size={18} strokeWidth={1.6} className={on ? 'fill-gold text-gold' : ''} />
    </button>
  );
}

export function ProductActions({ product, imageRef, compact = false, tone = 'dark', showDetails = true }: Props) {
  const { add } = useStore();
  const { openDetail } = useShowroom();
  const unavailable = product.stock === 'out_of_stock';
  return (
    <div className={`flex items-center gap-2 ${compact ? '' : 'flex-wrap'}`}>
      <button
        type="button"
        disabled={unavailable}
        onClick={() => add(product.id, imageRef?.current)}
        className="btn-gold min-h-11 flex-1 px-5 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <ShoppingBag size={16} strokeWidth={1.7} aria-hidden="true" />
        {unavailable ? 'Out of stock' : 'Add to Bag'}
      </button>
      {showDetails && (
        <button
          type="button"
          onClick={() => openDetail(product.id)}
          className={`min-h-11 rounded-full border px-5 text-[13px] font-medium tracking-wide transition-colors duration-300 ${
            tone === 'dark' ? 'border-on-night/30 text-on-night hover:border-gold hover:text-gold' : 'border-ink/25 text-ink hover:border-gold'
          }`}
        >
          View Details
        </button>
      )}
      <FavouriteButton product={product} tone={tone} />
    </div>
  );
}
