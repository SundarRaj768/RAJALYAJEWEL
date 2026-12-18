/**
 * Customer accounts (Phase 4.1). Separate from staff: a customer session can never
 * reach the admin, because admin access needs a staff role that only the owner grants.
 * Demo mode keeps customers in this browser; Supabase mode uses Supabase Auth and the
 * customer_* tables (row level security limits every customer to their own rows).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { backendMode, getBackend } from './index';
import { ApiError } from './types';

export interface Customer {
  id: string;
  email: string;
  email_verified: boolean;
  full_name: string;
  phone: string;
  order_updates_email: boolean;
  marketing_email: boolean;
  marketing_whatsapp: boolean;
  deletion_requested_at: string | null;
}
export type CustomerPrefs = Pick<Customer, 'full_name' | 'phone' | 'order_updates_email' | 'marketing_email' | 'marketing_whatsapp'>;
export interface Address {
  id: string;
  label: string;
  full_name: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
  country: 'IN';
  is_default: boolean;
}
export type AddressInput = Omit<Address, 'id' | 'is_default' | 'country'>;
export interface RemoteLook { client_id: string; name: string; items: { slot: string; product_id: string }[] }

export interface CustomerApi {
  readonly mode: 'demo' | 'supabase';
  current(): Promise<Customer | null>;
  onChange(cb: (c: Customer | null) => void): () => void;
  signUp(email: string, password: string, fullName: string, phone: string): Promise<{ needsVerification: boolean }>;
  signIn(email: string, password: string): Promise<Customer>;
  signInWithGoogle(): Promise<void>;
  signOut(): Promise<void>;
  resetPassword(email: string): Promise<void>;
  updateProfile(p: CustomerPrefs): Promise<void>;
  listAddresses(): Promise<Address[]>;
  saveAddress(a: AddressInput, id?: string): Promise<void>;
  deleteAddress(id: string): Promise<void>;
  setDefaultAddress(id: string): Promise<void>;
  getWishlist(): Promise<string[]>;
  syncWishlist(productIds: string[]): Promise<string[]>;
  listLooks(): Promise<RemoteLook[]>;
  saveLook(l: RemoteLook): Promise<void>;
  deleteLook(clientId: string): Promise<void>;
  requestDeletion(): Promise<void>;
  myData(): Promise<unknown>;
}

// ------------------------------------------------------------------ shared validation (same rules as the database)
export const PINCODE_RE = /^[1-9][0-9]{5}$/;
export const PHONE_RE = /^\+?[0-9][0-9 ]{8,16}$/;
export const INDIAN_STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka',
  'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];

export function validateAddress(a: AddressInput): Record<string, string> {
  const e: Record<string, string> = {};
  const bad = /[<>]/;
  if (!a.full_name.trim()) e.full_name = 'Enter the name for delivery';
  if (!PHONE_RE.test(a.phone.trim())) e.phone = 'Enter a 10-digit mobile number';
  if (a.line1.trim().length < 3) e.line1 = 'Enter the house number and street';
  if (a.city.trim().length < 2) e.city = 'Enter the city or town';
  if (!INDIAN_STATES.includes(a.state)) e.state = 'Choose the state';
  if (!PINCODE_RE.test(a.pincode.trim())) e.pincode = 'Enter a 6-digit PIN code';
  for (const k of ['full_name', 'line1', 'line2', 'landmark', 'city', 'district', 'label'] as const) if (bad.test(a[k])) e[k] = 'Remove < and > characters';
  return e;
}
export const passwordProblem = (pw: string) => (pw.length < 10 ? 'Use at least 10 characters' : /^(.)\1+$/.test(pw) ? 'Choose a less predictable password' : '');

// ------------------------------------------------------------------ demo (this browser only)
const KEY = 'ai-demo-customers-v1';
const SESSION = 'ai-demo-customer';
interface DCustomer extends Customer { password: string; addresses: Address[]; wishlist: string[]; looks: RemoteLook[] }
const read = (): DCustomer[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as DCustomer[];
  } catch {
    return [];
  }
};
/** Demo only: who is signed in as a customer in this browser (the demo shop reads it the way the database reads the login). */
export function demoCustomerSession(): { id: string; email: string } | null {
  try {
    const id = localStorage.getItem(SESSION);
    const c = id ? read().find((x) => x.id === id) : null;
    return c ? { id: c.id, email: c.email } : null;
  } catch {
    return null;
  }
}
const write = (all: DCustomer[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage blocked */
  }
};
const strip = ({ password: _p, addresses: _a, wishlist: _w, looks: _l, ...c }: DCustomer): Customer => (void [_p, _a, _w, _l], c);
/** Demo only: keep a salted hash in localStorage, never the password itself. */
async function demoHash(email: string, pw: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`aurum-demo:${email}:${pw}`));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}
const tick = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 60));

class DemoCustomerApi implements CustomerApi {
  readonly mode = 'demo' as const;
  private subs = new Set<(c: Customer | null) => void>();
  private me(): DCustomer | null {
    let id: string | null = null;
    try {
      id = localStorage.getItem(SESSION);
    } catch {
      /* blocked */
    }
    return read().find((c) => c.id === id) ?? null;
  }
  private edit(fn: (c: DCustomer) => void) {
    const all = read();
    const me = this.me();
    const c = me && all.find((x) => x.id === me.id);
    if (!c) throw new ApiError('Please sign in again', 'auth');
    fn(c);
    write(all);
  }
  private emit() {
    const c = this.me();
    this.subs.forEach((s) => s(c ? strip(c) : null));
  }
  async current() {
    const c = this.me();
    return tick(c ? strip(c) : null);
  }
  onChange(cb: (c: Customer | null) => void) {
    this.subs.add(cb);
    return () => void this.subs.delete(cb);
  }
  async signUp(email: string, password: string, fullName: string, phone: string) {
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new ApiError('Enter a valid email', 'invalid');
    const p = passwordProblem(password);
    if (p) throw new ApiError(p, 'invalid');
    if (phone && !PHONE_RE.test(phone)) throw new ApiError('Enter a 10-digit mobile number', 'invalid');
    const all = read();
    if (all.some((c) => c.email === e)) throw new ApiError('An account with this email already exists. Sign in instead.', 'conflict');
    const c: DCustomer = {
      id: crypto.randomUUID(), email: e, email_verified: true, full_name: fullName.replace(/[<>]/g, '').slice(0, 120), phone: phone.trim(),
      order_updates_email: true, marketing_email: false, marketing_whatsapp: false, deletion_requested_at: null,
      password: await demoHash(e, password), addresses: [], wishlist: [], looks: [],
    };
    write([...all, c]);
    localStorage.setItem(SESSION, c.id);
    this.emit();
    return tick({ needsVerification: false });
  }
  async signIn(email: string, password: string) {
    const e = email.trim().toLowerCase();
    const c = read().find((x) => x.email === e);
    if (!c || c.password !== (await demoHash(e, password))) throw new ApiError('Email or password is incorrect', 'auth');
    localStorage.setItem(SESSION, c.id);
    this.emit();
    return tick(strip(c));
  }
  async signInWithGoogle() {
    throw new ApiError('Google sign-in needs the live Supabase setup (Google is not configured in demo mode).', 'invalid');
  }
  async signOut() {
    localStorage.removeItem(SESSION);
    this.emit();
  }
  async resetPassword(email: string) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new ApiError('Enter a valid email', 'invalid');
    await tick(null); // demo: no email is sent
  }
  async updateProfile(p: CustomerPrefs) {
    if (p.phone && !PHONE_RE.test(p.phone)) throw new ApiError('Enter a 10-digit mobile number', 'invalid');
    this.edit((c) => Object.assign(c, { ...p, full_name: p.full_name.replace(/[<>]/g, '').slice(0, 120) }));
    this.emit();
  }
  async listAddresses() {
    return tick(this.me()?.addresses ?? []);
  }
  async saveAddress(a: AddressInput, id?: string) {
    const e = validateAddress(a);
    if (Object.keys(e).length) throw new ApiError(Object.values(e)[0], 'invalid', e);
    this.edit((c) => {
      if (id) c.addresses = c.addresses.map((x) => (x.id === id ? { ...x, ...a } : x));
      else c.addresses.push({ ...a, id: crypto.randomUUID(), country: 'IN', is_default: c.addresses.length === 0 });
    });
  }
  async deleteAddress(id: string) {
    this.edit((c) => {
      const wasDefault = c.addresses.find((x) => x.id === id)?.is_default;
      c.addresses = c.addresses.filter((x) => x.id !== id);
      if (wasDefault && c.addresses[0]) c.addresses[0].is_default = true;
    });
  }
  async setDefaultAddress(id: string) {
    this.edit((c) => c.addresses.forEach((x) => (x.is_default = x.id === id)));
  }
  async getWishlist() {
    return tick(this.me()?.wishlist ?? []);
  }
  async syncWishlist(ids: string[]) {
    let out: string[] = [];
    this.edit((c) => (out = c.wishlist = [...new Set(ids)]));
    return tick(out);
  }
  async listLooks() {
    return tick(this.me()?.looks ?? []);
  }
  async saveLook(l: RemoteLook) {
    this.edit((c) => (c.looks = [...c.looks.filter((x) => x.client_id !== l.client_id), l]));
  }
  async deleteLook(clientId: string) {
    this.edit((c) => (c.looks = c.looks.filter((x) => x.client_id !== clientId)));
  }
  async requestDeletion() {
    this.edit((c) => (c.deletion_requested_at = new Date().toISOString()));
    this.emit();
  }
  async myData() {
    const c = this.me();
    if (!c) throw new ApiError('Please sign in again', 'auth');
    const { password: _p, ...rest } = c;
    void _p;
    // orders live in the demo shop's data, keyed by this customer
    let orders: unknown[] = [];
    try {
      const shop = JSON.parse(localStorage.getItem('ai-demo-db-v1') ?? '{}') as { orders?: { user_id: string | null; order_number: string; placed_at: string; status: string; total_minor: number }[] };
      orders = (shop.orders ?? []).filter((o) => o.user_id === c.id).map(({ order_number, placed_at, status, total_minor }) => ({ order_number, placed_at, status, total_minor }));
    } catch {
      /* no shop data */
    }
    return { ...rest, orders };
  }
}

// ------------------------------------------------------------------ Supabase
/** The store's email sending is not set up yet (Supabase's built-in mail only reaches the project team). */
export function mailProblem(message: string): string | null {
  return /sending (confirmation|recovery|magic link)? ?email|email address.*not authorized|smtp|rate limit/i.test(message)
    ? 'We could not send the email just now. Please try again later or contact the store on WhatsApp or phone.'
    : null;
}

type Err = { message: string; code?: string } | null;
const ok = <T,>(r: { data: T; error: Err }): T => {
  if (r.error) throw new ApiError(r.error.code === '42501' ? 'Please sign in again' : r.error.message, r.error.code === '42501' ? 'auth' : 'unknown');
  return r.data;
};

class SupabaseCustomerApi implements CustomerApi {
  readonly mode = 'supabase' as const;
  private db: SupabaseClient;
  constructor(db: SupabaseClient) {
    this.db = db;
  }
  private async uid() {
    const { data } = await this.db.auth.getUser();
    if (!data.user) throw new ApiError('Please sign in again', 'auth');
    return data.user;
  }
  async current(): Promise<Customer | null> {
    const { data } = await this.db.auth.getUser();
    const u = data.user;
    if (!u) return null;
    const p = (await this.db.from('customer_profiles').select('*').eq('user_id', u.id).maybeSingle()).data as Record<string, unknown> | null;
    return {
      id: u.id, email: u.email ?? '', email_verified: !!u.email_confirmed_at,
      full_name: String(p?.full_name ?? ''), phone: String(p?.phone ?? ''),
      order_updates_email: p?.order_updates_email !== false, marketing_email: !!p?.marketing_email, marketing_whatsapp: !!p?.marketing_whatsapp,
      deletion_requested_at: (p?.deletion_requested_at as string) ?? null,
    };
  }
  onChange(cb: (c: Customer | null) => void) {
    const { data } = this.db.auth.onAuthStateChange(() => void this.current().then(cb, () => cb(null)));
    return () => data.subscription.unsubscribe();
  }
  async signUp(email: string, password: string, fullName: string, phone: string) {
    const p = passwordProblem(password);
    if (p) throw new ApiError(p, 'invalid');
    const r = await this.db.auth.signUp({
      email: email.trim(), password,
      options: { data: { full_name: fullName.trim(), phone: phone.trim() }, emailRedirectTo: `${window.location.origin}/#/account` },
    });
    if (r.error) throw new ApiError(mailProblem(r.error.message) ?? r.error.message, 'invalid');
    return { needsVerification: !r.data.session };
  }
  async signIn(email: string, password: string) {
    const r = await this.db.auth.signInWithPassword({ email: email.trim(), password });
    if (r.error) throw new ApiError(/confirm/i.test(r.error.message) ? 'Please verify your email first: open the link we sent you.' : 'Email or password is incorrect', 'auth');
    return (await this.current())!;
  }
  async signInWithGoogle() {
    const r = await this.db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}/#/account` } });
    if (r.error) throw new ApiError('Google sign-in is not set up yet', 'invalid');
  }
  async signOut() {
    await this.db.auth.signOut();
  }
  async resetPassword(email: string) {
    const r = await this.db.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/?reset=1#/account` });
    if (r.error) throw new ApiError(mailProblem(r.error.message) ?? r.error.message, 'invalid');
  }
  async updateProfile(p: CustomerPrefs) {
    const u = await this.uid();
    // read back what was written: a save that changed nothing must not say "saved"
    const save = async () => ok(await this.db.from('customer_profiles').update(p).eq('user_id', u.id).select('user_id')) as unknown[];
    let rows = await save();
    if (!rows?.length) {
      // an account older than customer profiles may have no row yet: make the user's own row, then save again
      await this.db.rpc('ensure_my_customer_profile');
      rows = await save();
    }
    if (!rows?.length) throw new ApiError('Your details could not be saved. Please sign in again and retry.', 'auth');
  }
  async listAddresses() {
    return ok(await this.db.from('customer_addresses').select('*').order('created_at')) as Address[];
  }
  async saveAddress(a: AddressInput, id?: string) {
    const e = validateAddress(a);
    if (Object.keys(e).length) throw new ApiError(Object.values(e)[0], 'invalid', e);
    const u = await this.uid();
    let rows: unknown[];
    if (id) rows = ok(await this.db.from('customer_addresses').update(a).eq('id', id).select('id')) as unknown[];
    else {
      const first = !(await this.listAddresses()).length;
      rows = ok(await this.db.from('customer_addresses').insert({ ...a, user_id: u.id, is_default: first }).select('id')) as unknown[];
    }
    if (!rows?.length) throw new ApiError('This address could not be saved. Please sign in again and retry.', 'auth');
  }
  async deleteAddress(id: string) {
    ok(await this.db.from('customer_addresses').delete().eq('id', id));
  }
  async setDefaultAddress(id: string) {
    ok(await this.db.rpc('set_default_address', { p_id: id }));
  }
  async getWishlist() {
    const u = await this.uid();
    const w = ok(await this.db.from('wishlists').select('id').eq('user_id', u.id).maybeSingle()) as { id: string } | null;
    if (!w) return [];
    return (ok(await this.db.from('wishlist_items').select('product_id').eq('wishlist_id', w.id).order('added_at')) as { product_id: string }[]).map((x) => x.product_id);
  }
  async syncWishlist(ids: string[]) {
    return ok(await this.db.rpc('sync_wishlist', { p_product_ids: ids })) as string[];
  }
  async listLooks() {
    const rows = ok(await this.db.from('saved_looks').select('client_id, name, saved_look_items(slot, product_id)').order('created_at')) as { client_id: string; name: string; saved_look_items: { slot: string; product_id: string }[] }[];
    return rows.map((r) => ({ client_id: r.client_id, name: r.name, items: r.saved_look_items }));
  }
  async saveLook(l: RemoteLook) {
    ok(await this.db.rpc('save_look', { p_client_id: l.client_id, p_name: l.name, p_items: l.items }));
  }
  async deleteLook(clientId: string) {
    ok(await this.db.from('saved_looks').delete().eq('client_id', clientId));
  }
  async requestDeletion() {
    ok(await this.db.rpc('request_account_deletion'));
  }
  async myData() {
    return ok(await this.db.rpc('my_data'));
  }
}

let instance: Promise<CustomerApi> | null = null;
export function getCustomerApi(): Promise<CustomerApi> {
  if (!instance) {
    instance = backendMode === 'supabase'
      ? getBackend().then((b) => new SupabaseCustomerApi((b as unknown as { db: SupabaseClient }).db))
      : Promise.resolve(new DemoCustomerApi());
  }
  return instance;
}
