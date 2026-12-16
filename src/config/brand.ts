/**
 * Central brand configuration.
 * Replace these placeholder values once the business details are final.
 */
export const brand = {
  /** Temporary name until the real business name is provided. */
  name: 'Aurum & Ivory',
  shortName: 'A&I',
  tagline: 'Heirloom jewellery, crafted by hand',
  logo: 'logo.svg',
  colors: {
    primary: '#C5A059', // Royal Gold
    secondary: '#123D32', // Emerald Green
    ivory: '#F5EFE6',
    espresso: '#211A14',
    champagne: '#D8BFA5',
  },
  currency: {
    code: 'INR',
    locale: 'en-IN',
    symbol: '₹',
  },
  contact: {
    phone: '+91 00000 00000',
    email: 'hello@example.com',
    address: '[Store address], [City], India',
    hours: 'Mon–Sat, 10:30 am – 8:30 pm',
    /** Digits only, with country code. Placeholder until confirmed. */
    whatsapp: '910000000000',
  },
  social: {
    instagram: 'https://instagram.com/',
    facebook: 'https://facebook.com/',
    youtube: 'https://youtube.com/',
  },
} as const;

export type Brand = typeof brand;
