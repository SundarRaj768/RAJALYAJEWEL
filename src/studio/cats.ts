import type { StudioCategory } from '../state/lookStore';

/** Collections in the studio rail, in display order. */
export const STUDIO_CATS: { id: StudioCategory; label: string; title: string }[] = [
  { id: 'looks', label: 'Looks', title: 'Complete Looks' },
  { id: 'necklaces', label: 'Necklaces', title: 'Necklace Collection' },
  { id: 'earrings', label: 'Earrings', title: 'Earring Collection' },
  { id: 'bangles', label: 'Bangles', title: 'Bangle Collection' },
  { id: 'rings', label: 'Rings', title: 'Ring Collection' },
  { id: 'bracelets', label: 'Bracelets', title: 'Bracelet Collection' },
  { id: 'bridal', label: 'Bridal Set', title: 'Bridal Sets' },
];

