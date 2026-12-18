import { TRYON } from '../config/features';
import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { chatLink, storeWhatsApp } from '../domain/whatsapp';
import { InstallApp } from '../pwa/InstallApp';
import { brand } from '../config/brand';
import { categories } from '../data/catalog';
import { useShowroom } from '../state/ShowroomContext';
import { asset } from '../utils/format';
import { contactOf, useSiteSettings } from '../state/siteSettings';

// Simple original glyphs (lucide no longer ships brand icons)
const Social = {
  Instagram: () => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
    </svg>
  ),
  Facebook: () => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M14 8h3V4h-3a4 4 0 0 0-4 4v3H7v4h3v6h4v-6h3l1-4h-4V8z" strokeLinejoin="round" />
    </svg>
  ),
  YouTube: () => (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="2.5" y="5.5" width="19" height="13" rx="4" /><path d="M10 9.5v5l4.5-2.5z" fill="currentColor" />
    </svg>
  ),
};

const YEAR = new Date().getFullYear();

export function Footer() {
  const site = useSiteSettings();
  const contact = contactOf(site.content);
  const { visitCategory } = useShowroom();
  const wa = storeWhatsApp(site.content);
  const whatsapp = wa ? chatLink(wa, `Hello ${site.name}, I would like to know more about a piece.`) : null;
  return (
    <footer className="bg-night text-on-night">
      <div className="rainbow-line" aria-hidden="true" />
      <div className="mx-auto grid max-w-[1400px] gap-12 px-5 py-16 md:grid-cols-12 md:px-10 md:py-20">
        <div className="md:col-span-4">
          <div className="flex items-center gap-3">
            <img src={asset(brand.logo)} alt="" className="h-9 w-9" />
            <span className="font-serif text-[28px]">{site.name}</span>
          </div>
          <p className="mt-3 max-w-[32ch] text-[14px] leading-relaxed text-on-night/65">{site.tagline}.</p>
          <InstallApp className="mt-6 mr-3" />
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noreferrer" className="btn-gold mt-6 min-h-12 px-6" data-testid="footer-whatsapp">
              <MessageCircle size={16} aria-hidden="true" /> Chat on WhatsApp
            </a>
          )}
        </div>

        <nav aria-label="Collections" className="md:col-span-3">
          <h2 className="text-[12px] tracking-[0.22em] text-champagne uppercase">Collections</h2>
          <ul className="mt-4 space-y-1">
            {categories.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => visitCategory(c.id)} className="min-h-10 text-[15px] text-on-night/80 hover:text-gold-light">
                  {c.name}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Explore" className="md:col-span-2">
          <h2 className="text-[12px] tracking-[0.22em] text-champagne uppercase">Explore</h2>
          <ul className="mt-4 space-y-1">
            {[
              ['#showroom', TRYON ? 'Showroom' : 'Shop'],
              ['#signature', 'Signature'],
              ['#bridal', 'Bridal'],
              ['#new-arrivals', 'New Arrivals'],
              ['#story', 'Our Story'],
            ].map(([href, label]) => (
              <li key={href}>
                <a href={href} className="inline-flex min-h-10 items-center text-[15px] text-on-night/80 hover:text-gold-light">{label}</a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="md:col-span-3">
          <h2 className="text-[12px] tracking-[0.22em] text-champagne uppercase">Visit & contact</h2>
          <ul className="mt-4 space-y-3 text-[14.5px] text-on-night/80">
            <li className="flex gap-3"><MapPin size={17} className="mt-0.5 shrink-0 text-gold" aria-hidden="true" />{contact.address}</li>
            <li className="flex gap-3"><Phone size={17} className="mt-0.5 shrink-0 text-gold" aria-hidden="true" /><a href={`tel:${contact.phone.replace(/\s/g, '')}`} className="hover:text-gold-light">{contact.phone}</a></li>
            <li className="flex gap-3"><Mail size={17} className="mt-0.5 shrink-0 text-gold" aria-hidden="true" /><a href={`mailto:${contact.email}`} className="hover:text-gold-light">{contact.email}</a></li>
            <li className="pl-8 text-on-night/75">{contact.hours}</li>
          </ul>
          <ul className="mt-6 flex gap-2" aria-label="Social media">
            {([
              ['Instagram', brand.social.instagram, Social.Instagram],
              ['Facebook', brand.social.facebook, Social.Facebook],
              ['YouTube', brand.social.youtube, Social.YouTube],
            ] as const).map(([name, href, Icon]) => (
              <li key={name}>
                <a href={href} target="_blank" rel="noreferrer" aria-label={`${site.name} on ${name}`} className="grid h-11 w-11 place-items-center rounded-full border border-on-night/20 text-on-night/85 hover:border-gold hover:text-gold-light">
                  <Icon />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-on-night/10">
        <div className="mx-auto flex max-w-[1400px] flex-wrap justify-between gap-3 px-5 py-6 text-[12.5px] text-on-night/70 md:px-10">
          <p>
            © {YEAR} {site.name}. All rights reserved. <a href="#/admin" className="ml-2 underline-offset-4 hover:text-on-night hover:underline">Staff login</a>
          </p>
          <p>Prices in INR. Jewellery is shown in real photographs as worn; names, prices and specifications are demo values.</p>
        </div>
      </div>
    </footer>
  );
}
