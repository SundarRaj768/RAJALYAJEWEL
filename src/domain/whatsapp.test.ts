import { describe, expect, it } from 'vitest';
import { chatLink, storeWhatsApp } from './whatsapp';

describe('store WhatsApp', () => {
  it('is hidden until a real number is published', () => {
    expect(storeWhatsApp({})).toBeNull();
    expect(storeWhatsApp({ 'contact.whatsapp': '+91 00000 00000' })).toBeNull();
    expect(storeWhatsApp({ 'contact.whatsapp': '12345' })).toBeNull();
  });
  it('keeps digits only and adds +91 to a 10-digit number', () => {
    expect(storeWhatsApp({ 'contact.whatsapp': '98765 43210' })).toBe('919876543210');
    expect(storeWhatsApp({ 'contact.whatsapp': '+91 98765-43210' })).toBe('919876543210');
  });
  it('builds a wa.me link with only the given text', () => {
    expect(chatLink('919876543210', 'Order EL-1 & help?')).toBe('https://wa.me/919876543210?text=Order%20EL-1%20%26%20help%3F');
  });
});
