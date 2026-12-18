import { categories } from './catalog';
import { gem, gemFor } from '../utils/gems';

/** Each category's own gem colour, in the shop's category order (so neighbours never share a colour). */
export function categoryGem(id: string) {
  const i = categories.findIndex((c) => c.id === id);
  return i >= 0 ? gem(i) : gemFor(id);
}
