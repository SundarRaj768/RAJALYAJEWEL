import { AnimatePresence, motion } from 'framer-motion';
import { TRYON } from '../config/features';
import { Check, Pencil, RotateCcw, ShoppingBag, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getProduct, products } from '../data/catalog';
import { useStore } from '../state/StoreContext';
import { useLook } from '../state/lookStore';
import { lookProductIds, lookTotal } from '../state/lookEngine';
import { recommendedForYou } from '../utils/recommend';
import { SafeImage } from './SafeImage';
import { formatPrice } from '../utils/format';

/** Wishlist and saved looks in one drawer. */
export function SavedDrawer() {
  const { wishlistOpen, setWishlistOpen, favourites, toggleFavourite, moveToBag } = useStore();
  const { saved, restore, renameLook, deleteLook } = useLook();
  const [tab, setTab] = useState<'wishlist' | 'looks'>('wishlist');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const close = () => setWishlistOpen(false);
  const recs = recommendedForYou(favourites, products, 3);

  useEffect(() => {
    if (!wishlistOpen) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => panel.current?.querySelector<HTMLElement>('button')?.focus(), 50);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wishlistOpen]);

  return (
    <AnimatePresence>
      {wishlistOpen && (
        <div className="fixed inset-0 z-[70]">
          <motion.div className="absolute inset-0 bg-[rgb(40_18_40/0.3)] backdrop-blur-[6px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label="Saved pieces and looks"
            initial={{ x: '100%' }}
            animate={{ x: 0, transition: { type: 'spring', stiffness: 260, damping: 32 } }}
            exit={{ x: '100%', transition: { duration: 0.3 } }}
            className="glass-drawer absolute inset-y-0 right-0 flex w-full max-w-[440px] flex-col text-ink"
            data-testid="saved-drawer"
          >
            <div className="flex items-center justify-between border-b border-white/70 px-6 py-5">
              <h2 className="font-serif text-[28px]">{TRYON ? 'Saved' : `Wishlist (${favourites.length})`}</h2>
              <button type="button" onClick={close} aria-label="Close saved" className="icon-glass grid h-11 w-11 place-items-center rounded-full"><X size={18} /></button>
            </div>
            {TRYON && <div className="flex gap-1 px-6 pt-4" role="tablist">
              {(['wishlist', 'looks'] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} type="button" onClick={() => setTab(t)} className={`min-h-10 flex-1 rounded-full text-[13px] font-medium ${tab === t ? 'btn-gold' : 'text-ink/75 hover:bg-white/60'}`}>
                  {t === 'wishlist' ? `Wishlist (${favourites.length})` : `Saved looks (${saved.length})`}
                </button>
              ))}
            </div>}

            <div className="flex-1 overflow-y-auto px-6 py-4">
              {tab === 'wishlist' && (
                <>
                  {favourites.length === 0 ? (
                    <p className="py-10 text-center text-[14px] text-ink/70">Tap the heart on any piece to keep it here.</p>
                  ) : (
                    <ul className="divide-y divide-ink/10">
                      <AnimatePresence initial={false}>
                        {favourites.map((id) => {
                          const p = getProduct(id);
                          if (!p) return null;
                          return (
                            <motion.li key={id} layout exit={{ opacity: 0, height: 0 }} className="flex gap-3 py-3" data-testid="wishlist-item">
                              <SafeImage src={p.thumb} alt="" className="h-20 w-20 rounded-xl object-cover" />
                              <div className="flex min-w-0 flex-1 flex-col">
                                <p className="font-serif text-[18px] leading-tight">{p.name}</p>
                                <p className="text-[13px] text-ink/75">{formatPrice(p.price)}</p>
                                <div className="mt-auto flex gap-2 pt-1">
                                  <button type="button" disabled={p.stock === 'out_of_stock'} onClick={() => moveToBag(p.id)} className="btn-gold min-h-10 px-4 text-[12.5px] disabled:opacity-40">
                                    <ShoppingBag size={14} aria-hidden="true" /> Move to bag
                                  </button>
                                  <button type="button" onClick={() => toggleFavourite(p.id)} aria-label={`Remove ${p.name} from wishlist`} className="grid h-10 w-10 place-items-center rounded-full border border-ink/15"><Trash2 size={15} /></button>
                                </div>
                              </div>
                            </motion.li>
                          );
                        })}
                      </AnimatePresence>
                    </ul>
                  )}
                  <h3 className="mt-6 text-[12px] tracking-[0.2em] text-gold-dark uppercase">Recommended for you</h3>
                  <ul className="mt-3 grid grid-cols-3 gap-3">
                    {recs.map((p) => (
                      <li key={p.id}>
                        <SafeImage src={p.images[0]} alt="" className="aspect-square w-full rounded-xl object-cover" />
                        <p className="mt-1 truncate text-[12.5px]">{p.name}</p>
                        <button type="button" onClick={() => toggleFavourite(p.id)} className="text-[12px] text-gold-dark underline-offset-2 hover:underline">Save</button>
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {tab === 'looks' && (
                saved.length === 0 ? (
                  <p className="py-10 text-center text-[14px] text-ink/70">Build a look in the studio and press “Save look”.</p>
                ) : (
                  <ul className="space-y-3">
                    <AnimatePresence initial={false}>
                      {saved.map((l) => {
                        const ids = lookProductIds(l.look);
                        return (
                          <motion.li key={l.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className="rounded-2xl border border-ink/10 p-4" data-testid="saved-look">
                            <div className="flex items-center gap-2">
                              {editing === l.id ? (
                                <form className="flex flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); renameLook(l.id, draft); setEditing(null); }}>
                                  <label className="sr-only" htmlFor={`rename-${l.id}`}>New name</label>
                                  <input id={`rename-${l.id}`} autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={60} className="min-h-10 min-w-0 flex-1 rounded-full border border-ink/20 px-3 text-[16px]" />
                                  <button type="submit" aria-label="Save name" className="grid h-10 w-10 place-items-center rounded-full bg-night text-on-night"><Check size={15} /></button>
                                </form>
                              ) : (
                                <>
                                  <p className="flex-1 font-serif text-[20px]">{l.name}</p>
                                  <button type="button" onClick={() => { setEditing(l.id); setDraft(l.name); }} aria-label={`Rename ${l.name}`} className="grid h-10 w-10 place-items-center rounded-full border border-ink/15"><Pencil size={14} /></button>
                                  <button type="button" onClick={() => deleteLook(l.id)} aria-label={`Delete ${l.name}`} className="grid h-10 w-10 place-items-center rounded-full border border-ink/15"><Trash2 size={14} /></button>
                                </>
                              )}
                            </div>
                            <div className="mt-2 flex -space-x-2">
                              {ids.map((id) => {
                                const p = getProduct(id);
                                return p ? <SafeImage key={id} src={p.cutout} alt={p.name} title={p.name} className="h-11 w-11 rounded-full border-2 border-on-night bg-emerald object-contain p-1" /> : null;
                              })}
                            </div>
                            <div className="mt-3 flex items-center justify-between">
                              <span className="text-[14px] text-ink/80">{ids.length} pieces · {formatPrice(lookTotal(l.look, (id) => getProduct(id)?.price))}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  restore(l.look);
                                  close();
                                  window.setTimeout(() => document.getElementById('studio')?.scrollIntoView({ behavior: 'smooth' }), 50);
                                }}
                                className="flex min-h-10 items-center gap-2 rounded-full bg-night px-4 text-[12.5px] font-medium text-on-night"
                              >
                                <RotateCcw size={14} aria-hidden="true" /> Restore look
                              </button>
                            </div>
                          </motion.li>
                        );
                      })}
                    </AnimatePresence>
                  </ul>
                )
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
