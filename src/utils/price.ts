import type { Product } from '../types';

/** Savings against the MRP, as a whole percent (0 when there is none). */
export const percentOff = (p: Pick<Product, 'price' | 'originalPrice'>) => (p.originalPrice && p.originalPrice > p.price ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100) : 0);

