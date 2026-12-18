import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { chatLink, storeWhatsApp } from '../domain/whatsapp';
import { InstallApp } from '../pwa/InstallApp';
import { brand } from '../config/brand';
import { categories } from '../data/catalog';
import { useShowroom } from '../state/ShowroomContext';
import { asset } from '../utils/format';
import { useSiteSettings } from '../state/siteSettings';

const YEAR = new Date().getFullYear();
const LIVE = !!import.meta.env.VITE_SUPABASE_URL;

/**
 * A small glass footer: the shop's categories, the account, and only the contact details the owner
 * has published (nothing invented or left as a placeholder).
 */
export function Footer() {
  const site = useSiteSettings();
  const { visitCategory } = useShowroom();
  const c = site.content;
  const wa = storeWhatsApp(c);
  const whatsapp = wa ? chatLink(wa, `Hello ${site.name}, I would like to know more about a piece.`) : null;
  const address = c['contact.address']?.trim();
  const phone = c['contact.phone']?.trim();
  const email = c['contact.email']?.trim();
  const hours = c['contact.hours']?.trim();
  const hasContact = !!(address || phone || email || hours);

  return (
    <footer className="relative z-[1] px-3 pt-6 pb-4 md:px-6" data-testid="site-footer">
      <div className="glass-panel mx-auto max-w-[1400px] overflow-hidden rounded-[28px]">
        <div className="rainbow-line" aria-hidden="true" />
        <div className="grid gap-8 px-5 py-8 md:grid-cols-12 md:px-10 md:py-10">
          <div className="md:col-span-5">
            <a href="#top" className="inline-flex items-center gap-3">
              <img src={asset(brand.logo)} alt="" className="h-9 w-9" />
              <span className="font-serif text-[26px] text-ink">{site.name}</span>
            </a>
            <p className="mt-2 max-w-[36ch] text-[14px] leading-relaxed text-ink/70">{site.tagline}.</p>
            <div className="mt-5 flex flex-wrap gap-2.5">
              {whatsapp && (
                <a href={whatsapp} target="_blank" rel="noreferrer" className="btn-gold btn-fresh inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-[13.5px]" data-testid="footer-whatsapp">
                  <MessageCircle size={16} aria-hidden="true" /> Chat on WhatsApp
                </a>
              )}
              <InstallApp />
            </div>
          </div>

          {categories.length > 0 && (
            <nav aria-label="Shop" className="md:col-span-3">
              <h2 className="text-[11.5px] font-bold tracking-[0.2em] text-ink/60 uppercase">Shop</h2>
              <ul className="mt-3 flex flex-wrap gap-2 md:flex-col md:gap-0.5">
                {categories.map((cat) => (
                  <li key={cat.id}>
                    <button type="button" onClick={() => visitCategory(cat.id)} className="footer-link min-h-10 text-[14.5px] text-ink/80">{cat.name}</button>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          <div className="md:col-span-4">
            <h2 className="text-[11.5px] font-bold tracking-[0.2em] text-ink/60 uppercase">{hasContact ? 'Contact' : 'Your account'}</h2>
            {hasContact && (
              <ul className="mt-3 space-y-2.5 text-[14px] text-ink/80" data-testid="footer-contact">
                {address && <li className="flex gap-3"><MapPin size={17} className="mt-0.5 shrink-0 text-[color:var(--j-ruby)]" aria-hidden="true" />{address}</li>}
                {phone && <li className="flex gap-3"><Phone size={17} className="mt-0.5 shrink-0 text-[color:var(--j-ruby)]" aria-hidden="true" /><a href={`tel:${phone.replace(/\s/g, '')}`} className="footer-link">{phone}</a></li>}
                {email && <li className="flex gap-3"><Mail size={17} className="mt-0.5 shrink-0 text-[color:var(--j-ruby)]" aria-hidden="true" /><a href={`mailto:${email}`} className="footer-link">{email}</a></li>}
                {hours && <li className="pl-8 text-ink/65">{hours}</li>}
              </ul>
            )}
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[14px]">
              <li><a href="#/account" className="footer-link inline-flex min-h-10 items-center text-ink/80">My account &amp; orders</a></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/60">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 text-[12.5px] text-ink/60 md:px-10">
            <p>© {YEAR} {site.name}. Prices in INR.</p>
            <p>
              {!LIVE && <span className="mr-3">Demo: names, prices and specifications are sample values.</span>}
              <a href="#/admin" className="footer-link">Staff login</a>
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
