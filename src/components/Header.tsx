import { InstallApp } from '../pwa/InstallApp';
import { AnimatePresence, motion, useScroll, useMotionValueEvent } from 'framer-motion';
import { Heart, Menu, ShoppingBag, UserRound, X } from 'lucide-react';
import { useCustomer } from '../account/sync';
import { useEffect, useState } from 'react';
import { brand } from '../config/brand';
import { useStore } from '../state/StoreContext';
import { asset } from '../utils/format';
import { useSiteSettings } from '../state/siteSettings';
import { TRYON } from '../config/features';

// the product-first shop has no sections to jump to: the header is the logo, account, saved and bag
const LINKS = TRYON ? [
  { href: '#showroom', label: 'Showroom' },
  { href: '#studio', label: 'Build Your Look' },
  { href: '#collections', label: 'Collections' },
  { href: '#signature', label: 'Signature' },
  { href: '#bridal', label: 'Bridal' },
  { href: '#new-arrivals', label: 'New Arrivals' },
  { href: '#story', label: 'Our Story' },
] : [];

export function Header({ visible }: { visible: boolean }) {
  const site = useSiteSettings();
  const { count, openBag, bagIconRef, bump, favourites, setWishlistOpen } = useStore();
  const [solid, setSolid] = useState(false);
  const [menu, setMenu] = useState(false);
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, 'change', (y) => setSolid(y > 80));

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu]);

  return (
    <motion.header
      initial={{ y: -40, opacity: 0 }}
      animate={visible ? { y: 0, opacity: 1, transition: { duration: 0.8, delay: 0.6, ease: [0.22, 1, 0.36, 1] } } : {}}
      className={`fixed inset-x-0 top-0 z-50 transition-[background-color,box-shadow,border-color] duration-500 ${
        solid || menu ? 'glass-bar is-solid' : 'glass-bar'
      }`}
      data-testid="site-header"
    >
      <div className={`mx-auto flex max-w-[1400px] items-center justify-between gap-3 px-4 transition-[height] duration-500 sm:px-5 md:px-10 ${solid ? 'h-14 md:h-16' : 'h-16 md:h-20'}`}>
        <a href="#top" className="flex min-w-0 items-center gap-2 sm:gap-3" aria-label={`${site.name} home`}>
          <img src={asset(brand.logo)} alt="" className="h-7 w-7 md:h-8 md:w-8" />
          <span className="font-serif text-[19px] tracking-[0.04em] whitespace-nowrap text-on-night sm:text-[22px] md:text-[24px]">{site.name}</span>
        </a>

        {LINKS.length > 0 && <nav aria-label="Main" className="hidden xl:block">
          <ul className="flex items-center gap-7 2xl:gap-8">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} className="nav-link whitespace-nowrap text-[13px] tracking-[0.08em] text-on-night/85 hover:text-on-night">
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>}

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <AccountLink />
          <button
            type="button"
            onClick={() => setWishlistOpen(true)}
            aria-label={`Open wishlist and saved looks, ${favourites.length} saved`}
            className="relative grid h-11 w-11 place-items-center icon-glass rounded-full text-on-night"
            data-testid="wishlist-button"
          >
            <Heart size={18} strokeWidth={1.6} />
            {favourites.length > 0 && (
              <motion.span key={favourites.length} initial={{ scale: 1.6 }} animate={{ scale: 1 }} className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-semibold text-ink" data-testid="wishlist-count">
                {favourites.length}
              </motion.span>
            )}
          </button>
          <motion.button
            ref={bagIconRef}
            key={bump}
            type="button"
            onClick={openBag}
            aria-label={`Open shopping bag, ${count} ${count === 1 ? 'item' : 'items'}`}
            initial={bump ? { scale: 1.25 } : false}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 400, damping: 14 }}
            className="relative grid h-11 w-11 place-items-center icon-glass rounded-full text-on-night"
            data-testid="bag-button"
          >
            <ShoppingBag size={18} strokeWidth={1.6} />
            {count > 0 && (
              <span key={count} className="pop-in absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold text-white shadow" style={{ background: 'var(--j-grad)' }} data-testid="bag-count">
                {count}
              </span>
            )}
          </motion.button>
          {LINKS.length > 0 && <button
            type="button"
            onClick={() => setMenu((m) => !m)}
            aria-expanded={menu}
            aria-controls="mobile-menu"
            aria-label={menu ? 'Close menu' : 'Open menu'}
            className="grid h-11 w-11 place-items-center icon-glass rounded-full text-on-night xl:hidden"
          >
            {menu ? <X size={18} /> : <Menu size={18} />}
          </button>}
        </div>
      </div>

      <AnimatePresence>
        {menu && (
          <motion.nav
            id="mobile-menu"
            aria-label="Mobile"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-t border-on-night/10 xl:hidden"
          >
            <motion.ul
              initial="hidden"
              animate="show"
              variants={{ show: { transition: { staggerChildren: 0.05, delayChildren: 0.1 } } }}
              className="flex flex-col px-5 py-4"
            >
              {LINKS.map((l) => (
                <motion.li key={l.href} variants={{ hidden: { opacity: 0, x: -12 }, show: { opacity: 1, x: 0 } }}>
                  <a
                    href={l.href}
                    onClick={() => setMenu(false)}
                    className="flex min-h-12 items-center font-serif text-[26px] text-on-night"
                  >
                    {l.label}
                  </a>
                </motion.li>
              ))}
              <motion.li variants={{ hidden: { opacity: 0, x: -12 }, show: { opacity: 1, x: 0 } }} className="mt-3">
                <InstallApp />
              </motion.li>
            </motion.ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </motion.header>
  );
}

function AccountLink() {
  const customer = useCustomer((s) => s.customer);
  return (
    <a
      href="#/account"
      aria-label={customer ? `Your account, ${customer.full_name || customer.email}` : 'Sign in or create an account'}
      className="relative grid h-11 w-11 place-items-center icon-glass rounded-full text-on-night"
      data-testid="account-link"
    >
      <UserRound size={18} strokeWidth={1.6} />
      {customer && <span className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-night bg-gold" aria-hidden="true" />}
    </a>
  );
}
