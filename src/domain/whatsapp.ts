/**
 * Free WhatsApp click-to-chat (wa.me links). The shopper's own WhatsApp opens with a message they can edit and send;
 * nothing is sent automatically, a click is not an order, and no personal details travel in the link.
 */

/** The store's WhatsApp number (digits with country code), only once the owner has published a real one. */
export function storeWhatsApp(content: Record<string, string>): string | null {
  const digits = (content['contact.whatsapp'] ?? '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15 || /^0+$/.test(digits.slice(-10))) return null;
  // a bare 10-digit Indian number gets +91
  return digits.length === 10 ? `91${digits}` : digits;
}

export const chatLink = (number: string, text: string) => `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
