import { AnimatePresence, motion } from 'framer-motion';
import { TryOnButton } from '../tryon/TryOnButton';
import { canTryOn } from '../tryon/route';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useStore } from '../state/StoreContext';
import { getProduct, stockLabel } from '../data/catalog';
import { formatPrice } from '../utils/format';
import { SafeImage } from './SafeImage';
import { isLook } from '../state/bagReducer';
import type { Product } from '../types';

/** Sliding shopping bag panel. Checkout is a future-phase feature. */
export function BagDrawer() {
  const { bagOpen, closeBag, lines, setQty, remove, subtotal, count } = useStore();
  const panel = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!bagOpen) return;
    lastFocus.current = document.activeElement as HTMLElement;
    const t = window.setTimeout(() => panel.current?.querySelector<HTMLElement>('button')?.focus(), 50);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeBag();
      if (e.key === 'Tab' && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>('button:not([disabled]),a[href]');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      lastFocus.current?.focus?.();
    };
  }, [bagOpen, closeBag]);

  return (
    <AnimatePresence>
      {bagOpen && (
        <div className="fixed inset-0 z-[70]" data-testid="bag-drawer">
          <motion.div
            className="absolute inset-0 bg-night/60 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeBag}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label="Shopping bag"
            initial={{ x: '100%' }}
            animate={{ x: 0, transition: { type: 'spring', stiffness: 260, damping: 32 } }}
            exit={{ x: '100%', transition: { duration: 0.35, ease: [0.4, 0, 1, 1] } }}
            className="absolute inset-y-0 right-0 flex w-full max-w-[440px] flex-col bg-day text-ink shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-ink/10 px-6 py-5">
              <div>
                <p className="text-[11px] tracking-[0.24em] text-ink/75 uppercase">Your selection</p>
                <h2 className="font-serif text-[28px]">Shopping Bag ({count})</h2>
              </div>
              <button type="button" onClick={closeBag} aria-label="Close shopping bag" className="grid h-11 w-11 place-items-center rounded-full border border-ink/15 hover:border-gold">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4">
              {lines.length === 0 ? (
                <div className="grid h-full place-items-center text-center">
                  <div>
                    <ShoppingBag className="mx-auto text-gold" size={32} strokeWidth={1.3} />
                    <p className="mt-4 font-serif text-[22px]">Your bag is empty</p>
                    <p className="mt-1 text-[14px] text-ink/65">Explore the showroom and add a piece you love.</p>
                  </div>
                </div>
              ) : (
                <ul className="divide-y divide-ink/10">
                  <AnimatePresence initial={false}>
                    {lines.map((l) => {
                      if (isLook(l)) {
                        const pieces = l.productIds.map((id) => getProduct(id)).filter(Boolean) as Product[];
                        const each = pieces.reduce((t, p) => t + p.price, 0);
                        return (
                          <motion.li key={l.id} layout initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40, height: 0 }} className="py-4" data-testid="bag-line" data-kind="look">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-[11px] tracking-[0.2em] text-gold-dark uppercase">Complete look · {pieces.length} pieces</p>
                                <p className="font-serif text-[20px] leading-tight">{l.name}</p>
                              </div>
                              <button type="button" onClick={() => remove(l.id)} aria-label={`Remove ${l.name}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink/75 hover:text-ink">
                                <Trash2 size={16} />
                              </button>
                            </div>
                            <ul className="mt-2 flex flex-wrap gap-2">
                              {pieces.map((p) => (
                                <li key={p.id} className="flex items-center gap-2 rounded-full bg-soft/40 py-1 pr-3 pl-1 text-[12px]">
                                  <SafeImage src={p.thumb} alt="" className="h-7 w-7 rounded-full object-cover" />
                                  {p.name}
                                </li>
                              ))}
                            </ul>
                            <div className="mt-3 flex items-center justify-between">
                              <QtyControl label={l.name} qty={l.quantity} onChange={(q) => setQty(l.id, q)} />
                              <span className="font-medium">{formatPrice(each * l.quantity)}</span>
                            </div>
                          </motion.li>
                        );
                      }
                      const p = getProduct(l.productId);
                      if (!p) return null;
                      return (
                        <motion.li
                          key={l.productId}
                          layout
                          initial={{ opacity: 0, x: 20 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 40, height: 0 }}
                          className="flex gap-4 py-4"
                          data-testid="bag-line"
                        >
                          <SafeImage src={p.thumb} alt="" className="h-24 w-24 shrink-0 rounded-xl object-cover" />
                          <div className="flex min-w-0 flex-1 flex-col">
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-serif text-[19px] leading-tight">{p.name}</p>
                              <button type="button" onClick={() => remove(p.id)} aria-label={`Remove ${p.name}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink/75 hover:text-ink">
                                <Trash2 size={16} />
                              </button>
                            </div>
                            <p className="text-[12px] text-ink/75">{p.sku} · {stockLabel[p.stock]}</p>
                            <div className="mt-auto flex items-center justify-between pt-2">
                              <QtyControl label={p.name} qty={l.quantity} onChange={(q) => setQty(p.id, q)} />
                              <span className="font-medium">{formatPrice(p.price * l.quantity)}</span>
                            </div>
                          </div>
                        </motion.li>
                      );
                    })}
                  </AnimatePresence>
                </ul>
              )}
            </div>

            <div className="border-t border-ink/10 px-6 py-5">
              <div className="flex items-baseline justify-between">
                <span className="text-[14px] text-ink/70">Subtotal</span>
                <span className="font-serif text-[26px]" data-testid="bag-subtotal">{formatPrice(subtotal)}</span>
              </div>
              <p className="mt-1 text-[12px] text-ink/75">Delivery and any taxes are shown at checkout, where the store confirms prices and stock.</p>
              <a href="#/checkout" onClick={closeBag} data-testid="go-checkout"
                className="mt-4 flex min-h-12 w-full items-center justify-center rounded-full bg-night text-[14px] font-medium text-on-night hover:bg-gold-dark">
                Checkout
              </a>
              {(() => { const t = lines.flatMap((l) => (l.kind === "look" ? l.productIds : [l.productId])).find((id) => canTryOn(id)); return t ? <TryOnButton productId={t} onOpen={closeBag} label="Try on pieces in your bag" className="mt-2 w-full border border-ink/20 hover:border-gold" /> : null; })()}
              <button type="button" onClick={closeBag} className="mt-2 min-h-11 w-full rounded-full text-[13px] font-medium underline-offset-4 hover:underline">
                Continue browsing
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

function QtyControl({ label, qty, onChange }: { label: string; qty: number; onChange: (q: number) => void }) {
  return (
    <div className="flex items-center rounded-full border border-ink/15">
      <button type="button" onClick={() => onChange(qty - 1)} aria-label={`Decrease quantity of ${label}`} className="grid h-11 w-11 place-items-center">
        <Minus size={14} />
      </button>
      <span className="w-6 text-center text-[14px] font-medium" aria-live="polite" data-testid="bag-qty">{qty}</span>
      <button type="button" onClick={() => onChange(qty + 1)} aria-label={`Increase quantity of ${label}`} className="grid h-11 w-11 place-items-center">
        <Plus size={14} />
      </button>
    </div>
  );
}
