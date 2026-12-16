import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { CategoryId, Look, Product, SavedLook, Slot } from '../types';
import { getProduct, products, productsFor } from '../data/catalog';
import { DEFAULT_PHOTO, usePlacements } from '../placement';
import { PREVIEW_ID, hasPreview } from '../placement/preview';
import { safeStorage } from '../utils/format';
import { DEFAULT_LOOK, applySelection, removeProduct, removeSlot, sanitizeLook, sanitizeSavedLooks } from './lookEngine';
import type { Hand } from './lookEngine';

/** Where the studio camera looks: a look photo, and either a piece in it or the full view. */
export interface CameraState {
  photo: string;
  focus: string;
}

/** The studio rail has the catalogue categories plus "looks" (the complete photographed looks). */
export type StudioCategory = CategoryId | 'looks';

/** Camera on the preview model: the piece if it has a preview layer, else the whole model. */
export function previewCamera(category: StudioCategory | null, product?: Product, look: Look = {}): CameraState {
  if (product) return { photo: PREVIEW_ID, focus: hasPreview(product.id) ? product.id : 'full' };
  if (!category || category === 'looks' || category === 'bridal' || category === 'new-arrivals') return { photo: PREVIEW_ID, focus: 'full' };
  const worn = Object.values(look).map((id) => id && getProduct(id)).find((p) => p && p.category === category && hasPreview(p.id));
  return { photo: PREVIEW_ID, focus: worn ? worn.id : 'full' };
}

export type StageMode = 'photo' | 'preview';

export function cameraForCategory(category: StudioCategory | null, product?: Product, current?: CameraState, look: Look = {}): CameraState {
  const cfg = usePlacements.getState().config;
  const photo = current?.photo && cfg.looks[current.photo] ? current.photo : DEFAULT_PHOTO;
  if (product) return { photo: product.look, focus: product.id };
  if (!category || category === 'looks' || category === 'new-arrivals') return { photo, focus: 'full' };
  if (category === 'bridal') {
    const set = products.find((p) => p.id === look.necklace && p.category === 'bridal') ?? productsFor('bridal')[0];
    return { photo: set?.look ?? photo, focus: 'full' };
  }
  // a piece of this category in the photo on screen
  const here = cfg.looks[photo].pieces.find((x) => getProduct(x.productId)?.category === category);
  if (here) return { photo, focus: here.productId };
  // otherwise the piece of this category the visitor is wearing, or the first one
  const worn = Object.values(look).map((id) => id && getProduct(id)).find((p) => p && p.category === category);
  const first = worn || productsFor(category)[0];
  return first ? { photo: first.look, focus: first.id } : { photo, focus: 'full' };
}

interface LookState {
  // selection domain
  look: Look;
  select: (product: Product, hand?: Hand) => void;
  removeProduct: (productId: string) => void;
  removeSlot: (slot: Slot) => void;
  resetLook: () => void;
  restore: (look: Look) => void;
  // "Real photos" or "Preview model"
  mode: StageMode;
  setMode: (m: StageMode) => void;
  // studio browsing
  category: StudioCategory;
  productId: string | null;
  setCategory: (c: StudioCategory) => void;
  /** show a complete look photo; with `wear`, put all of its pieces on the look */
  showLook: (photo: string, wear?: boolean) => void;
  setProductId: (id: string | null) => void;
  // camera domain
  camera: CameraState;
  zoom: number;
  setCamera: (c: CameraState) => void;
  setZoom: (z: number) => void;
  // saved looks
  saved: SavedLook[];
  saveLook: (name: string) => SavedLook | null;
  renameLook: (id: string, name: string) => void;
  deleteLook: (id: string) => void;
  // ui preferences
  infoOpen: boolean;
  setInfoOpen: (v: boolean) => void;
}

const exists = (id: string) => !!getProduct(id);

export const useLook = create<LookState>()(
  persist(
    (set, get) => ({
      look: DEFAULT_LOOK,
      select: (product, hand) => set((s) => ({ look: applySelection(s.look, product, hand ?? (product.category === 'bangles' ? 'both' : undefined)) })),
      removeProduct: (id) => set((s) => ({ look: removeProduct(s.look, id) })),
      removeSlot: (slot) => set((s) => ({ look: removeSlot(s.look, slot) })),
      resetLook: () => set({ look: {} }),
      restore: (look) => set({ look: sanitizeLook(look, exists) }),

      mode: 'photo',
      setMode: (mode) =>
        set((s) => {
          const p = s.productId ? getProduct(s.productId) : undefined;
          if (mode === 'preview') return { mode, camera: previewCamera(s.category, p && hasPreview(p.id) ? p : undefined, s.look), zoom: 1 };
          return { mode, camera: p ? cameraForCategory(s.category, p) : cameraForCategory(s.category, undefined, { photo: DEFAULT_PHOTO, focus: 'full' }, s.look), zoom: 1 };
        }),

      category: 'necklaces',
      productId: null,
      setCategory: (category) =>
        set((s) => ({
          category,
          productId: null,
          camera: s.mode === 'preview' && category !== 'looks' ? previewCamera(category, undefined, s.look) : cameraForCategory(category, undefined, s.camera.photo === PREVIEW_ID ? undefined : s.camera, s.look),
          mode: category === 'looks' ? 'photo' : s.mode,
          zoom: 1,
        })),
      setProductId: (productId) => {
        const p = productId ? getProduct(productId) : undefined;
        set((s) => ({ productId, camera: p ? (s.mode === 'preview' ? previewCamera(s.category, p) : cameraForCategory(s.category, p)) : s.camera, zoom: 1 }));
      },
      showLook: (photo, wear = false) => {
        const cfg = usePlacements.getState().config.looks[photo];
        if (!cfg) return;
        set((s) => {
          let look = s.look;
          if (wear) {
            const pieces = cfg.pieces.map((x) => getProduct(x.productId)).filter((p): p is Product => !!p);
            // single pieces first; a set only when the photo has no separate necklace
            const singles = pieces.filter((p) => p.category !== 'bridal');
            const chosen = singles.some((p) => p.category === 'necklaces') ? singles : [...pieces.filter((p) => p.category === 'bridal').slice(0, 1), ...singles];
            look = chosen.reduce((l, p) => applySelection(l, p, p.category === 'bangles' ? 'both' : undefined), {} as Look);
          }
          return { look, mode: 'photo', camera: { photo, focus: 'full' }, zoom: 1 };
        });
      },

      camera: { photo: DEFAULT_PHOTO, focus: 'full' },
      zoom: 1,
      setCamera: (camera) => set({ camera, zoom: 1 }),
      setZoom: (zoom) => set({ zoom: Math.min(2.5, Math.max(0.6, zoom)) }),

      saved: [],
      saveLook: (name) => {
        const look = get().look;
        if (!Object.keys(look).length) return null;
        const entry: SavedLook = { id: `look-${Date.now().toString(36)}`, name: name.trim() || `Look ${get().saved.length + 1}`, look, createdAt: Date.now() };
        set((s) => ({ saved: [entry, ...s.saved].slice(0, 30) }));
        return entry;
      },
      renameLook: (id, name) => set((s) => ({ saved: s.saved.map((l) => (l.id === id ? { ...l, name: name.trim().slice(0, 60) || l.name } : l)) })),
      deleteLook: (id) => set((s) => ({ saved: s.saved.filter((l) => l.id !== id) })),

      infoOpen: false,
      setInfoOpen: (infoOpen) => set({ infoOpen }),
    }),
    {
      name: 'ai-look-v1',
      version: 1,
      storage: createJSONStorage(() => safeStorage('local') ?? { getItem: () => null, setItem: () => {}, removeItem: () => {} }),
      partialize: (s) => ({ look: s.look, saved: s.saved }),
      // never trust stored data: drop unknown products and malformed entries
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<LookState>;
        return {
          ...current,
          look: p.look ? sanitizeLook(p.look, exists) : current.look,
          saved: sanitizeSavedLooks(p.saved, exists),
        };
      },
    },
  ),
);
