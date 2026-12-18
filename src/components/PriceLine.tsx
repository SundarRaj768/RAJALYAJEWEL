import { formatPrice } from '../utils/format';
import { percentOff } from '../utils/price';
import type { Product } from '../types';

/** Price with the MRP struck through and the saving, when there is one. */
export function PriceLine({ product, size = 'sm' }: { product: Product; size?: 'sm' | 'lg' }) {
  const off = percentOff(product);
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 ${size === 'lg' ? 'text-[26px]' : 'text-[15px]'} font-medium text-ink`} data-testid="price-line">
      {off > 0 && <span className={`${size === 'lg' ? 'text-[20px]' : 'text-[13px]'} font-medium text-[#b3261e]`}>-{off}%</span>}
      <span>{formatPrice(product.price)}</span>
      {off > 0 && <span className={`${size === 'lg' ? 'text-[15px]' : 'text-[12.5px]'} font-normal text-ink/55`}>MRP <s>{formatPrice(product.originalPrice!)}</s></span>}
    </p>
  );
}

