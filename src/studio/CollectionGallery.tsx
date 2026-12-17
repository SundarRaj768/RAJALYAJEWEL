import { Check, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { productsFor } from '../data/catalog';
import { useCatalogueVersion } from '../data/useCatalogue';
import { useLook } from '../state/lookStore';
import { lookImage, usePlacements } from '../placement';
import { SafeImage } from '../components/SafeImage';
import { asset, formatPrice } from '../utils/format';
import { usePreload } from '../hooks/usePreload';
import { lookProductIds } from '../state/lookEngine';
import type { Product } from '../types';
import { CategoryIcon } from './icons';
import { STUDIO_CATS } from './cats';
import { flyToModel } from './fly';
import { hasPreview } from '../placement/preview';

const STYLE_LABEL: Record<Product['style'], string> = { temple: 'Temple', kundan: 'Kundan', diamond: 'Diamond', traditional: 'Traditional', bridal: 'Bridal', antique: 'Antique', contemporary: 'Contemporary' };

/** Vertical rail of collections (desktop), styled like the showroom's gold-outline icons. */
export function CategoryRail({ className = '' }: { className?: string }) {
  const { category, setCategory } = useLook();
  return (
    <nav aria-label="Studio collections" className={className}>
      <ul className="studio-glass flex flex-col overflow-hidden rounded-[22px] p-1.5">
        {STUDIO_CATS.map((c, i) => {
          const on = category === c.id;
          return (
            <li key={c.id} className={i ? 'border-t border-gold/15' : ''}>
              <button
                type="button"
                onClick={() => setCategory(c.id)}
                aria-pressed={on}
                className={`flex w-[84px] flex-col items-center gap-0.5 rounded-[16px] px-1.5 py-1.5 text-[11.5px] xl:w-[100px] xl:py-2 xl:text-[12.5px] transition-colors ${
                  on ? 'bg-gold/20 text-gold-light shadow-[inset_0_0_0_1px_var(--color-gold)]' : 'text-on-night/85 hover:text-gold-light'
                }`}
              >
                <span className={on ? 'text-gold-light' : 'text-gold'}><CategoryIcon id={c.id} /></span>
                {c.label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Category chips with icons. On phones they sit in a bar along the bottom of the screen. */
export function CategoryChips({ compact = false }: { compact?: boolean }) {
  const { category, setCategory } = useLook();
  return (
    <nav aria-label="Studio collections">
      <ul className={compact ? 'no-scrollbar flex gap-1 overflow-x-auto px-2' : 'flex flex-wrap gap-1.5'}>
        {STUDIO_CATS.map((c) => (
          <li key={c.id} className="shrink-0">
            <button
              type="button"
              onClick={() => setCategory(c.id)}
              aria-pressed={category === c.id}
              className={`flex min-h-12 min-w-[64px] flex-col items-center justify-center gap-0.5 rounded-[14px] px-2 text-[11px] font-medium transition-colors ${
                category === c.id ? 'bg-gold/15 text-gold-light shadow-[inset_0_0_0_1px_var(--color-gold)]' : 'text-on-night/80'
              }`}
            >
              <CategoryIcon id={c.id} size={22} />
              {c.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * The collection strip along the bottom of the studio: style filters and a
 * scrolling row of real pieces. Choosing a piece adds it to the look and moves
 * the camera to it on the photo it was shot in.
 */
export function CollectionGallery({ compact = false, aside }: { compact?: boolean; aside?: ReactNode }) {
  const { category, productId, setProductId, select, look, camera, showLook, mode } = useLook();
  const strip = useRef<HTMLUListElement>(null);
  const [picked, setPicked] = useState<{ cat: string; id: string }>({ cat: '', id: 'all' });
  const filter = picked.cat === category ? picked.id : 'all';
  const setFilter = (id: string) => setPicked({ cat: category, id });
  const config = usePlacements((s) => s.config);
  const isLooks = category === 'looks';
  useCatalogueVersion();
  const all = isLooks ? [] : productsFor(category);
  const styles = [...new Set(all.map((p) => p.style))];
  const filters = [{ id: 'all', label: 'All' }, ...styles.map((s) => ({ id: s, label: STYLE_LABEL[s] })), ...(all.some((p) => p.newArrival) ? [{ id: 'new', label: 'New' }] : [])];
  const list = filter === 'all' ? all : filter === 'new' ? all.filter((p) => p.newArrival) : all.filter((p) => p.style === filter);
  const index = Math.max(0, list.findIndex((p) => p.id === productId));
  const worn = new Set(lookProductIds(look));
  const meta = STUDIO_CATS.find((c) => c.id === category) ?? STUDIO_CATS[1];

  usePreload(isLooks ? config.order.map((id) => config.looks[id].image) : [-1, 1, 2].flatMap((d) => {
    const p = list[(index + d + list.length) % list.length];
    return p ? [lookImage(p.look) || p.overlay, p.thumb] : [];
  }));

  const choose = (p: Product, from?: HTMLElement | null) => {
    // only fly when the piece is new to the look or changes the photo
    if (p.id !== productId) flyToModel(from);
    setProductId(p.id);
    select(p);
  };
  const step = (d: number) => {
    const p = list[(index + d + list.length) % list.length];
    if (p) choose(p);
  };
  const scroll = (d: number) => strip.current?.scrollBy({ left: d * (strip.current.clientWidth * 0.7), behavior: 'smooth' });

  // keep the chosen tile in view by scrolling the strip only (never the page)
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>(`[data-id="${isLooks ? camera.photo : productId}"]`);
    const ul = strip.current;
    if (!ul || !el) return;
    const l = el.getBoundingClientRect(), r = ul.getBoundingClientRect();
    if (l.left < r.left || l.right > r.right) ul.scrollTo({ left: ul.scrollLeft + (l.left - r.left) - (r.width - l.width) / 2, behavior: 'smooth' });
  }, [productId, camera.photo, isLooks]);

  const onKey = (e: KeyboardEvent) => {
    if (isLooks) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  };

  const tile = compact ? 'w-[112px]' : 'w-[128px]';

  return (
    <div className="min-w-0">
      <div className="flex items-end justify-between gap-4">
      <div className={`flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2 ${compact ? 'px-4' : ''}`}>
        <h3 className={`font-serif text-on-night ${compact ? 'text-[22px]' : 'text-[28px]'}`}>
          {meta.title}
          <span className="mt-1 block h-px w-24 bg-gradient-to-r from-gold to-transparent" aria-hidden="true" />
        </h3>
        {isLooks ? (
          <button type="button" onClick={() => showLook(camera.photo, true)} className="btn-gold min-h-10 px-4 text-[13px]" data-testid="wear-look">
            <Sparkles size={15} aria-hidden="true" /> Wear this complete look
          </button>
        ) : (
          filters.length > 2 && (
            <div role="group" aria-label="Filter by style" className="no-scrollbar flex gap-1 overflow-x-auto">
              {filters.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  aria-pressed={filter === f.id}
                  className={`min-h-9 shrink-0 rounded-full px-4 text-[13px] transition-colors ${filter === f.id ? 'bg-gold font-medium text-ink' : 'text-on-night/80 hover:text-gold-light'}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )
        )}
      </div>
      {aside}
      </div>
      <div className={`relative mt-3 flex items-center gap-3 ${compact ? '' : 'px-1'}`}>
        {!compact && (
          <button type="button" onClick={() => scroll(-1)} aria-label="Scroll collection left" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-gold/50 text-gold-light hover:bg-gold/10">
            <ChevronLeft size={18} />
          </button>
        )}
        <ul
          ref={strip}
          onKeyDown={onKey}
          aria-label={`${meta.title} pieces`}
          className={`no-scrollbar flex min-w-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto py-1 ${compact ? 'px-4' : ''}`}
          data-testid="studio-gallery"
        >
          {isLooks
            ? config.order.map((id, i) => {
                const l = config.looks[id];
                const active = camera.photo === id;
                return (
                  <li key={id} className="shrink-0 snap-start">
                    <button
                      type="button"
                      data-id={id}
                      onClick={() => showLook(id)}
                      aria-pressed={active}
                      aria-label={`Look ${i + 1}: ${l.title}`}
                      className={`group relative block ${compact ? 'w-[92px]' : 'w-[118px]'} overflow-hidden rounded-[16px] border-2 text-left transition-colors ${active ? 'border-gold' : 'border-transparent hover:border-gold/50'}`}
                    >
                      <img src={asset(l.thumb)} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover object-top transition-transform duration-500 group-hover:scale-105" />
                      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-night/90 to-transparent px-2 pt-6 pb-1.5 font-serif text-[13px] leading-tight text-on-night">{l.title.split('·')[1]?.trim()}</span>
                    </button>
                  </li>
                );
              })
            : list.map((p) => {
                const active = p.id === productId;
                const on = worn.has(p.id);
                return (
                  <li key={p.id} className="shrink-0 snap-start">
                    <button
                      type="button"
                      data-id={p.id}
                      onClick={(e) => choose(p, e.currentTarget.querySelector('img'))}
                      aria-pressed={active}
                      aria-label={`${p.name}, ${formatPrice(p.price)}${on ? ', in your look' : ''}`}
                      className={`group relative flex ${tile} flex-col text-left`}
                    >
                      <span className={`relative block aspect-square overflow-hidden rounded-[16px] border-2 bg-night2 transition-colors ${active ? 'border-gold' : on ? 'border-gold/45' : 'border-transparent group-hover:border-gold/40'}`}>
                        <SafeImage src={p.thumb} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-110" />
                        {mode === 'preview' && !hasPreview(p.id) && (
                          <span className="absolute inset-x-0 bottom-0 bg-night/80 py-0.5 text-center text-[10.5px] text-on-night/85">Real photo only</span>
                        )}
                        {on && (
                          <span className="absolute top-2 right-2 grid h-7 w-7 place-items-center rounded-full bg-gold text-ink shadow" aria-hidden="true">
                            <Check size={15} strokeWidth={3} />
                          </span>
                        )}
                      </span>
                      <span className="block truncate px-0.5 pt-1.5 font-serif text-[15px] text-on-night">{p.name}</span>
                      <span className="block px-0.5 text-[12px] text-gold-light">{formatPrice(p.price)}</span>
                    </button>
                  </li>
                );
              })}
        </ul>
        {!compact && (
          <button type="button" onClick={() => scroll(1)} aria-label="Scroll collection right" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-gold/50 text-gold-light hover:bg-gold/10">
            <ChevronRight size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
