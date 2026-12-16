import { motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { categories } from '../data/catalog';
import type { CategoryId } from '../types';

interface Props {
  active: CategoryId | null;
  onSelect: (c: CategoryId | null) => void;
  variant: 'bar' | 'chips';
}

/** Category selector. A "bar" floats over the desktop showroom; "chips" scroll sideways on phones. */
export function CategoryNav({ active, onSelect, variant }: Props) {
  const list = useRef<HTMLUListElement>(null);
  // keep the active chip visible inside the sideways-scrolling row
  useEffect(() => {
    const el = list.current;
    const btn = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !btn) return;
    const b = btn.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const left = el.scrollLeft + (b.left - r.left) - el.clientWidth / 2 + b.width / 2;
    el.scrollTo({ left, behavior: 'smooth' });
  }, [active]);
  const items: { id: CategoryId | null; name: string }[] = [
    { id: null, name: 'Overview' },
    ...categories.map((c) => ({ id: c.id, name: c.id === 'bridal' ? 'Bridal' : c.name })),
  ];
  return (
    <nav aria-label="Showroom collections" className={variant === 'bar' ? '' : 'w-full'}>
      <ul
        ref={list}
        className={
          variant === 'bar'
            ? 'no-scrollbar flex max-w-[calc(100vw-48px)] items-center gap-1 overflow-x-auto rounded-full border border-on-night/15 bg-night/70 p-1.5 backdrop-blur-md'
            : 'no-scrollbar flex snap-x gap-2 overflow-x-auto px-5 pb-1'
        }
      >
        {items.map((c) => {
          const on = active === c.id;
          return (
            <li key={c.name} className="relative shrink-0 snap-start">
              <button
                type="button"
                onClick={() => onSelect(c.id)}
                aria-pressed={on}
                className={`relative z-10 min-h-11 rounded-full px-3.5 text-[12.5px] font-medium tracking-wide transition-colors duration-300 ${
                  variant === 'chips' && !on ? 'border border-on-night/20' : ''
                } ${on ? 'text-ink' : 'text-on-night/85 hover:text-on-night'}`}
              >
                {on && (
                  <motion.span
                    layoutId={`cat-pill-${variant}`}
                    className="absolute inset-0 -z-10 rounded-full bg-gold"
                    transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                  />
                )}
                {c.name}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
