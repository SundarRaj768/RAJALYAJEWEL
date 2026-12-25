import { create } from 'zustand';
import { brand } from '../config/brand';

/** Owner-managed site settings; each falls back to config/brand.ts until published from the admin. */
export interface SiteSettings {
  name: string;
  tagline: string;
  /** published website text by key (announcement, story.title, story.body, contact.*) */
  content: Record<string, string>;
  introEnabled: boolean;
  /** "Only 2 left" on the shop when stock is low (owner's choice) */
  showStockCount: boolean;
  set: (s: Partial<Omit<SiteSettings, 'set'>>) => void;
}
export const useSiteSettings = create<SiteSettings>((set) => ({
  name: brand.name,
  tagline: brand.tagline,
  content: {},
  introEnabled: true,
  showStockCount: true,
  set: (s) => set(s),
}));

/** Contact details: published content first, then the placeholders in config/brand.ts. */
export function contactOf(content: Record<string, string>) {
  return {
    address: content['contact.address'] || brand.contact.address,
    phone: content['contact.phone'] || brand.contact.phone,
    email: content['contact.email'] || brand.contact.email,
    hours: content['contact.hours'] || brand.contact.hours,
    whatsapp: (content['contact.whatsapp'] || brand.contact.whatsapp).replace(/\D/g, ''),
  };
}
