import raw from './products.json';
import type { Category, CategoryId, Product, SiteBanner, Slot } from '../types';
import { validateProducts } from './validate';

/*
  The catalogue the site renders. It starts from the bundled snapshot (or the
  last catalogue this browser saw) and is replaced when the live catalogue
  arrives from the data layer (src/data/live.ts). These are live ES module
  bindings: importers always see the current values.
*/
export let categories: Category[] = raw.categories as Category[];
// the live shop starts empty and shows only what the owner has published; the demo starts from the bundled sample
const LIVE = !!import.meta.env.VITE_SUPABASE_URL;
export let products: Product[] = LIVE ? [] : (raw.products as unknown as Product[]);
export let featuredProducts: Product[] = [];
/** the shop's banner slider (none until the owner adds some) */
export let banners: SiteBanner[] = [];
export let newArrivals: Product[] = [];
let byId = new Map<string, Product>();
let version = 0;
const listeners = new Set<() => void>();

function index() {
  byId = new Map(products.map((p) => [p.id, p]));
  featuredProducts = products.filter((p) => p.featured);
  newArrivals = products.filter((p) => p.newArrival);
}
index();

if (import.meta.env.DEV) {
  const problems = validateProducts(products);
  if (problems.length) console.warn('[catalog] product data problems:', problems);
}

/** Replaces the catalogue and re-renders subscribers. */
export function setCatalogue(next: { categories: Category[]; products: Product[]; banners?: SiteBanner[] }) {
  categories = next.categories;
  products = next.products;
  banners = next.banners ?? [];
  index();
  version++;
  listeners.forEach((l) => l());
}
export const catalogueVersion = () => version;
export function subscribeCatalogue(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export const getProduct = (id: string) => byId.get(id);

export function productsFor(category: CategoryId): Product[] {
  if (category === 'new-arrivals') return products.filter((p) => p.newArrival);
  return products.filter((p) => p.category === category);
}

export const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? id;

export const stockLabel: Record<Product['stock'], string> = {
  in_stock: 'In stock',
  low_stock: 'Only a few left',
  made_to_order: 'Made to order · 3–4 weeks',
  out_of_stock: 'Out of stock',
};

export const SLOT_LABEL: Record<Slot, string> = {
  necklace: 'Necklace',
  earrings: 'Earrings',
  bangleLeft: 'Bangles · left wrist',
  bangleRight: 'Bangles · right wrist',
  bracelet: 'Bracelet',
  ring: 'Ring',
  tikka: 'Maang tikka',
};
export const SLOT_ORDER: Slot[] = ['necklace', 'earrings', 'tikka', 'bangleLeft', 'bangleRight', 'bracelet', 'ring'];
