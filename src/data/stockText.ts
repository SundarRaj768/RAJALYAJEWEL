import { stockLabel } from './catalog';
import type { Product } from '../types';

/**
 * The stock line on the shop. Low stock says "Only 2 left" when the owner shows counts, otherwise it reads like
 * any piece in stock. Out of stock and made to order always say so.
 */
export function stockLine(p: Product, showCount: boolean, long = false): { text: string; tone: 'out' | 'low' | 'ok' } {
  if (p.stock === 'out_of_stock') return { text: stockLabel.out_of_stock, tone: 'out' };
  if (p.stock === 'low_stock') {
    if (!showCount) return { text: stockLabel.in_stock, tone: 'ok' };
    if (p.stockQty > 0) return { text: long ? `Only ${p.stockQty} left in stock` : `Only ${p.stockQty} left`, tone: 'low' };
    return { text: stockLabel.low_stock, tone: 'low' };
  }
  return { text: stockLabel[p.stock], tone: 'ok' };
}
