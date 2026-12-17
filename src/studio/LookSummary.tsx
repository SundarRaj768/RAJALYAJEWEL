import { AnimatePresence, motion } from 'framer-motion';
import { Heart, RotateCcw, ShoppingBag, X } from 'lucide-react';
import { useState } from 'react';
import { getProduct, SLOT_LABEL, SLOT_ORDER } from '../data/catalog';
import { useLook } from '../state/lookStore';
import { lookProductIds, lookTotal } from '../state/lookEngine';
import { useStore } from '../state/StoreContext';
import { SafeImage } from '../components/SafeImage';
import { formatPrice } from '../utils/format';
import type { Slot } from '../types';

function rowLabel(slots: Slot[], category: string) {
  if (category === 'bridal') return 'Bridal set';
  if (slots.includes('bangleLeft') && slots.includes('bangleRight')) return 'Bangles (pair)';
  return slots.map((s) => SLOT_LABEL[s]).join(' + ');
}

/** "Build Your Look": every piece chosen, the combined price, and what to do with it. */
export function LookSummary({ className = '' }: { className?: string }) {
  const { look, removeProduct, resetLook, saveLook, setProductId } = useLook();
  const { addLook } = useStore();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [saved, setSaved] = useState<string | null>(null);

  // one row per product; a set or a pair shows the slots it fills
  const rows: { id: string; slots: Slot[] }[] = [];
  SLOT_ORDER.forEach((slot) => {
    const id = look[slot];
    if (!id) return;
    const row = rows.find((r) => r.id === id);
    if (row) row.slots.push(slot);
    else rows.push({ id, slots: [slot] });
  });
  const ids = lookProductIds(look);
  const total = lookTotal(look, (id) => getProduct(id)?.price);

  const doSave = () => {
    const entry = saveLook(name);
    if (entry) {
      setSaved(entry.name);
      setNaming(false);
      setName('');
      window.setTimeout(() => setSaved(null), 2500);
    }
  };

  return (
    <section aria-labelledby="look-title" className={`studio-glass rounded-[24px] p-4 xl:p-5 ${className}`} data-testid="look-summary">
      <div className="flex items-baseline justify-between gap-2 border-b border-gold/20 pb-3">
        <h3 id="look-title" className="font-serif text-[28px] leading-none text-on-night">Build Your Look</h3>
        <span className="text-[12px] text-on-night/75">{ids.length} {ids.length === 1 ? 'piece' : 'pieces'}</span>
      </div>
      {rows.length === 0 ? (
        <p className="mt-4 text-[14px] leading-relaxed text-on-night/70">Pick pieces from any collection, or tap a gold dot on the photo. Each piece joins your look without removing the others.</p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          <AnimatePresence initial={false}>
            {rows.map((r) => {
              const p = getProduct(r.id);
              if (!p) return null;
              return (
                <motion.li
                  key={r.id}
                  layout
                  initial={{ opacity: 0, x: 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, height: 0, marginTop: 0 }}
                  className="flex items-center gap-2.5 rounded-[14px] border border-gold/15 bg-black/15 p-1 pr-0"
                  data-testid="look-item"
                >
                  <button type="button" onClick={() => setProductId(p.id)} className="shrink-0" aria-label={`Show ${p.name} on the photo`}>
                    <SafeImage src={p.thumb} alt="" className="h-10 w-10 rounded-[10px] object-cover" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] text-on-night/65">{rowLabel(r.slots, p.category)}</p>
                    <p className="truncate font-serif text-[15.5px] leading-tight text-on-night">{p.name}</p>
                  </div>
                  <span className="shrink-0 text-[13px] font-medium text-gold-light">{formatPrice(p.price)}</span>
                  <button type="button" onClick={() => removeProduct(p.id)} aria-label={`Remove ${p.name} from the look`} className="grid h-11 w-9 shrink-0 place-items-center text-on-night/70 hover:text-on-night">
                    <X size={16} />
                  </button>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
      <div className="mt-3 flex items-baseline justify-between border-t border-gold/20 pt-2.5">
        <span className="text-[18px] text-on-night">Total</span>
        <span className="font-serif text-[28px] text-on-night" data-testid="look-total">{formatPrice(total)}</span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" disabled={!ids.length} onClick={() => addLook('My look', ids)} aria-label="Add complete look to bag" className="btn-gold col-span-2 min-h-12 w-full text-[16px] disabled:opacity-40">
          <ShoppingBag size={18} aria-hidden="true" /> Add to Bag
        </button>
        <button type="button" disabled={!ids.length} onClick={() => setNaming((v) => !v)} aria-expanded={naming} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-gold/45 text-[13.5px] text-on-night hover:border-gold disabled:opacity-40">
          <Heart size={16} aria-hidden="true" /> Save Look
        </button>
        <button type="button" disabled={!ids.length} onClick={resetLook} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full text-[13.5px] text-on-night/85 hover:text-gold-light disabled:opacity-40">
          <RotateCcw size={15} aria-hidden="true" /> Reset Look
        </button>
      </div>
      <AnimatePresence>
        {naming && (
          <motion.form
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
            onSubmit={(e) => { e.preventDefault(); doSave(); }}
          >
            <label htmlFor="look-name" className="mt-2 block text-[12px] text-on-night/70">Name this look</label>
            <div className="mt-1 flex gap-2">
              <input id="look-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Reception evening" className="min-h-11 min-w-0 flex-1 rounded-full border border-on-night/20 bg-night/60 px-4 text-[16px] text-on-night placeholder:text-on-night/40" />
              <button type="submit" className="btn-gold min-h-11 px-5">Save</button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
      <p className={`text-[12.5px] text-gold-light ${saved ? 'mt-2' : 'sr-only'}`} aria-live="polite">{saved ? `Saved “${saved}”. Find it under Saved looks.` : ''}</p>
    </section>
  );
}
