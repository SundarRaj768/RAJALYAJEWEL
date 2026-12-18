import { useEffect, useState } from 'react';
import { TRYON } from '../config/features';
import type { FormEvent, ReactNode } from 'react';
import { ArrowLeft, Bell, Heart, Home, LifeBuoy, LogOut, MapPin, Package, RotateCcw, Shield, Sparkles, Truck, UserRound } from 'lucide-react';
import { getCustomerApi, passwordProblem, validateAddress } from '../api/customer';
import { AddressFields, blankAddress } from './AddressFields';
import { readBag } from '../checkout/bag';
import { STATUS_TONE } from '../checkout/OrderPage';
import { getBackend } from '../api';
import { istDateTime, ORDER_STATUS_LABEL } from '../domain/orders';
import type { OrderSummary } from '../domain/orders';
import type { Address, AddressInput, CustomerApi, CustomerPrefs } from '../api/customer';
import { Badge, Button, Card, Empty, FeedbackProvider, Modal, PageHeader, TextInput, Toggle, useConfirm, useToast } from '../admin/ui';
import { getProduct } from '../data/catalog';
import { refreshCatalogue } from '../data/live';
import { useLook } from '../state/lookStore';
import { contactOf, useSiteSettings } from '../state/siteSettings';
import { chatLink, storeWhatsApp } from '../domain/whatsapp';
import { asset, formatPrice } from '../utils/format';
import { FAV_EVENT, FAV_KEY, startCustomerSync, useCustomer } from './sync';

const SECTIONS: { key: string; label: string; icon: typeof Home }[] = [
  { key: 'profile', label: 'Profile', icon: UserRound },
  { key: 'orders', label: 'My orders', icon: Package },
  { key: 'track', label: 'Track an order', icon: Truck },
  { key: 'addresses', label: 'Addresses', icon: MapPin },
  { key: 'wishlist', label: 'Wishlist', icon: Heart },
  { key: 'looks', label: 'Saved looks', icon: Sparkles },
  { key: 'returns', label: 'Returns & cancellations', icon: RotateCcw },
  { key: 'notifications', label: 'Notifications', icon: Bell },
  { key: 'privacy', label: 'Privacy', icon: Shield },
  { key: 'support', label: 'Help & support', icon: LifeBuoy },
];
const sectionOf = () => window.location.hash.replace(/^#\/?account\/?/, '').split('/')[0] || 'profile';

export default function AccountApp() {
  useEffect(() => {
    document.title = `Your account · ${useSiteSettings.getState().name}`;
    startCustomerSync();
    void refreshCatalogue();
  }, []);
  return (
    <div className="account-root">
      <FeedbackProvider>
        <Gate />
      </FeedbackProvider>
    </div>
  );
}

function useApiOnce() {
  const [api, setApi] = useState<CustomerApi | null>(null);
  useEffect(() => void getCustomerApi().then(setApi), []);
  return api;
}

function Shell({ children }: { children: ReactNode }) {
  const site = useSiteSettings();
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pt-5 pb-16 md:px-8">
      <div className="mb-6 flex items-center justify-between gap-3">
        <a href="#/" className="inline-flex min-h-11 items-center gap-2 text-[13.5px] text-a-muted hover:text-a-text"><ArrowLeft size={16} /> Back to the shop</a>
        <span className="font-serif text-[22px]">{site.name}</span>
      </div>
      {children}
    </div>
  );
}

function Gate() {
  const { customer, ready } = useCustomer();
  const api = useApiOnce();
  if (!ready || !api) return <Shell><p role="status" className="py-20 text-center text-a-muted">Loading…</p></Shell>;
  if (!customer) return <Shell><SignIn api={api} /></Shell>;
  return <Shell><Dashboard api={api} /></Shell>;
}

// ------------------------------------------------------------------ sign in / register / reset
function SignIn({ api }: { api: CustomerApi }) {
  const toast = useToast();
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in');
  const [f, setF] = useState({ email: '', password: '', name: '', phone: '' });
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    setNote('');
    if (mode === 'up' && passwordProblem(f.password)) return setErr(passwordProblem(f.password));
    setBusy(true);
    try {
      if (mode === 'in') await api.signIn(f.email, f.password);
      else if (mode === 'up') {
        const r = await api.signUp(f.email, f.password, f.name, f.phone);
        if (r.needsVerification) setNote('Almost done: we sent a link to your email. Open it to verify your account, then sign in.');
        else toast('ok', 'Welcome! Your account is ready.');
      } else {
        await api.resetPassword(f.email);
        setNote('If this email has an account, a reset link is on its way.');
      }
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const title = mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create your account' : 'Reset your password';
  return (
    <div className="mx-auto grid max-w-[980px] items-start gap-6 md:grid-cols-[1fr_420px]">
      <div className="hidden md:block">
        <p className="text-[11px] tracking-[0.28em] text-a-accent uppercase">Your account</p>
        <h1 className="mt-3 font-serif text-[48px] leading-[1.05]">Keep your favourite pieces and looks in one place</h1>
        <p className="mt-4 max-w-[46ch] text-[15px] text-a-muted">Save addresses for faster checkout, keep your wishlist and styled looks on every device, and follow your orders. You can also shop as a guest.</p>
      </div>
      <form onSubmit={submit} noValidate className="a-card space-y-4 p-6" aria-labelledby="auth-title">
        <h2 id="auth-title" className="font-serif text-[30px]">{title}</h2>
        {mode === 'up' && <TextInput label="Full name" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
        <TextInput label="Email" type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        {mode === 'up' && <TextInput label="Mobile number (optional)" type="tel" autoComplete="tel" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />}
        {mode !== 'reset' && <TextInput label="Password" type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} required hint={mode === 'up' ? 'At least 10 characters' : undefined} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />}
        {err && <p role="alert" className="text-[13px] text-a-danger">{err}</p>}
        {note && <p role="status" className="rounded-xl bg-a-accent-soft px-3 py-2 text-[13px]">{note}</p>}
        <Button tone="primary" type="submit" busy={busy} className="w-full">{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</Button>
        {mode !== 'reset' && (
          <Button className="w-full" onClick={() => api.signInWithGoogle().catch((x) => setErr((x as Error).message))}>Continue with Google</Button>
        )}
        <div className="flex flex-wrap justify-between gap-2 text-[13px]">
          {mode === 'in' ? <button type="button" className="text-a-accent" onClick={() => setMode('up')}>Create an account</button> : <button type="button" className="text-a-accent" onClick={() => setMode('in')}>I have an account</button>}
          {mode === 'in' && <button type="button" className="text-a-muted hover:text-a-text" onClick={() => setMode('reset')}>Forgot password?</button>}
        </div>
        {mode === 'up' && <p className="text-[12px] text-a-muted">We only send messages about your orders. Offers are off unless you switch them on in your account.</p>}
        {api.mode === 'demo' && <p className="text-[12px] text-a-muted">Demo: accounts are kept in this browser only and no emails are sent.</p>}
      </form>
    </div>
  );
}

// ------------------------------------------------------------------ dashboard
function Dashboard({ api }: { api: CustomerApi }) {
  const customer = useCustomer((s) => s.customer)!;
  const [section, setSection] = useState(sectionOf);
  const [bagCount] = useState(() => readBag().reduce((n, l) => n + l.quantity, 0));
  useEffect(() => {
    const on = () => setSection(sectionOf());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <nav aria-label="Account" className="min-w-0 lg:sticky lg:top-6 lg:self-start">
        <p className="mb-3 px-1 text-[13px] text-a-muted">Signed in as<br /><b className="font-medium text-a-text">{customer.full_name || customer.email}</b></p>
        <ul className="flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible">
          {SECTIONS.filter((x) => TRYON || x.key !== 'looks').map(({ key, label, icon: Icon }) => (
            <li key={key} className="shrink-0">
              <a href={`#/account/${key}`} aria-current={section === key ? 'page' : undefined}
                onClick={(e) => e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })}
                className={`flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-[13.5px] whitespace-nowrap ${section === key ? 'bg-a-accent-soft font-medium text-a-accent' : 'text-a-muted hover:bg-white/60 hover:text-a-text'}`}>
                <Icon size={16} aria-hidden="true" /> {label}
              </a>
            </li>
          ))}
          <li className="shrink-0"><button type="button" onClick={() => void api.signOut()} className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-[13.5px] text-a-muted hover:text-a-text"><LogOut size={16} /> Sign out</button></li>
        </ul>
      </nav>
      <main id="main" className="min-w-0">
        {bagCount > 0 && (
          <a href="#/checkout" className="mb-4 flex min-h-12 items-center justify-between rounded-2xl bg-a-accent-soft px-4 text-[13.5px]" data-testid="continue-checkout">
            <span>You have {bagCount} {bagCount === 1 ? 'piece' : 'pieces'} in your bag.</span>
            <span className="font-medium text-a-accent">Continue to checkout →</span>
          </a>
        )}
        {section === 'profile' && <Profile api={api} />}
        {section === 'orders' && <Orders />}
        {section === 'track' && <Track />}
        {section === 'addresses' && <Addresses api={api} />}
        {section === 'wishlist' && <Wishlist />}
        {TRYON && section === 'looks' && <Looks />}
        {section === 'returns' && <Returns />}
        {section === 'notifications' && <Notifications api={api} />}
        {section === 'privacy' && <Privacy api={api} />}
        {section === 'support' && <Support />}
      </main>
    </div>
  );
}

function prefsOf(c: NonNullable<ReturnType<typeof useCustomer.getState>['customer']>): CustomerPrefs {
  return { full_name: c.full_name, phone: c.phone, order_updates_email: c.order_updates_email, marketing_email: c.marketing_email, marketing_whatsapp: c.marketing_whatsapp };
}

function Profile({ api }: { api: CustomerApi }) {
  const c = useCustomer((s) => s.customer)!;
  const toast = useToast();
  const [p, setP] = useState(() => prefsOf(c));
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.updateProfile(p);
      useCustomer.setState({ customer: { ...c, ...p } });
      toast('ok', 'Profile saved');
    } catch (x) {
      toast('error', (x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader title="Profile" />
      <Card>
        <form onSubmit={save} className="grid max-w-[520px] gap-4">
          <TextInput label="Full name" autoComplete="name" value={p.full_name} onChange={(e) => setP({ ...p, full_name: e.target.value })} />
          <TextInput label="Email" value={c.email} disabled hint={c.email_verified ? 'Verified' : 'Not verified yet: open the link in your email'} />
          <TextInput label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} />
          <div><Button tone="primary" type="submit" busy={busy}>Save profile</Button></div>
        </form>
      </Card>
    </>
  );
}

function Orders() {
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    void getBackend().then((b) => b.listMyOrders()).then(setOrders, (e: Error) => setError(e.message || 'Could not load your orders'));
  }, []);
  return (
    <>
      <PageHeader title="My orders" />
      {error && <p role="alert" className="text-a-danger">{error}</p>}
      {!orders && !error && <p role="status" className="text-a-muted">Loading…</p>}
      {orders && !orders.length && <Empty title="No orders yet">Orders you place while signed in appear here.</Empty>}
      {orders && orders.length > 0 && (
        <ul className="grid gap-3" data-testid="my-orders">
          {orders.map((o) => (
            <li key={o.order_number}>
              <a href={`#/order/${o.token}`} className="a-card flex flex-wrap items-center justify-between gap-3 p-4 hover:border-a-accent">
                <span>
                  <b className="font-medium">{o.order_number}</b>
                  <span className="block text-[13px] text-a-muted">{istDateTime(o.placed_at)} IST · {o.items} {o.items === 1 ? 'piece' : 'pieces'}</span>
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone={STATUS_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                  <span className="font-medium">{formatPrice(o.total_minor / 100)}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
function Track() {
  return (
    <>
      <PageHeader title="Track an order" />
      <Empty title="Open an order to follow it">Each order in <a className="text-a-accent" href="#/account/orders">My orders</a> shows its status and history. Courier tracking is added when the store ships it.</Empty>
    </>
  );
}
function Returns() {
  return (
    <>
      <PageHeader title="Returns & cancellations" />
      <Empty title="No requests">Cancellation and return requests for your orders will be made and followed here, under the store's published policy.</Empty>
    </>
  );
}

function Addresses({ api }: { api: CustomerApi }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [list, setList] = useState<Address[] | null>(null);
  const [edit, setEdit] = useState<{ id?: string; a: AddressInput } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const reload = () => api.listAddresses().then(setList, (x) => toast('error', (x as Error).message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void reload(), []);
  async function save() {
    if (!edit) return;
    const e = validateAddress(edit.a);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await api.saveAddress(edit.a, edit.id);
      toast('ok', 'Address saved');
      setEdit(null);
      void reload();
    } catch (x) {
      toast('error', (x as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const f = edit?.a;
  const set = (p: Partial<AddressInput>) => setEdit((x) => (x ? { ...x, a: { ...x.a, ...p } } : x));
  return (
    <>
      <PageHeader title="Addresses" sub="Delivery is within India for now." actions={<Button tone="primary" onClick={() => { setErrors({}); setEdit({ a: { ...blankAddress } }); }}>Add address</Button>} />
      {!list ? <p role="status" className="text-a-muted">Loading…</p> : !list.length ? <Empty title="No saved addresses">Add one to check out faster.</Empty> : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="address-list">
          {list.map((a) => (
            <li key={a.id} className="a-card p-4">
              <p className="flex items-center gap-2 text-[14px] font-medium">{a.label}{a.is_default && <Badge tone="accent">Default</Badge>}</p>
              <p className="mt-1 text-[13.5px] leading-relaxed text-a-muted">{a.full_name} · {a.phone}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ''}{a.landmark ? ` (near ${a.landmark})` : ''}<br />{a.city}{a.district ? `, ${a.district}` : ''}, {a.state} {a.pincode}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Button tone="ghost" onClick={() => { const { id, is_default: _d, country: _c, ...rest } = a; void _d; void _c; setErrors({}); setEdit({ id, a: rest }); }}>Edit</Button>
                {!a.is_default && <Button tone="ghost" onClick={() => api.setDefaultAddress(a.id).then(reload)}>Make default</Button>}
                <Button tone="ghost" onClick={async () => { if (await confirm({ title: 'Delete this address?', body: `${a.label}: ${a.line1}, ${a.city}`, confirm: 'Delete', danger: true })) void api.deleteAddress(a.id).then(reload); }}>Delete</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Modal wide open={!!edit} title={edit?.id ? 'Edit address' : 'New address'} onClose={() => setEdit(null)} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button tone="primary" busy={busy} onClick={save}>Save address</Button></>}>
        {f && <AddressFields value={f} errors={errors} onChange={set} />}
      </Modal>
    </>
  );
}

function readFavs(): string[] {
  try {
    return JSON.parse(localStorage.getItem(FAV_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}
function Wishlist() {
  const [ids, setIds] = useState(readFavs);
  useEffect(() => {
    const on = () => setIds(readFavs());
    window.addEventListener(FAV_EVENT, on);
    return () => window.removeEventListener(FAV_EVENT, on);
  }, []);
  const items = ids.map((id) => getProduct(id)).filter((p): p is NonNullable<typeof p> => !!p);
  function remove(id: string) {
    const next = ids.filter((x) => x !== id);
    localStorage.setItem(FAV_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(FAV_EVENT, { detail: next }));
    setIds(next);
    void import('./sync').then((m) => m.pushWishlist(next));
  }
  return (
    <>
      <PageHeader title="Wishlist" sub="Kept in your account, so it follows you to other devices." />
      <SyncNote />
      {!items.length ? <Empty title="Your wishlist is empty">Tap the heart on any piece in the shop to keep it here.</Empty> : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3" data-testid="account-wishlist">
          {items.map((p) => (
            <li key={p.id} className="a-card overflow-hidden">
              <a href={`#/product/${encodeURIComponent(p.id)}`}><img src={asset(p.thumb)} alt="" className="aspect-square w-full object-cover" loading="lazy" /></a>
              <div className="p-3">
                <p className="truncate text-[13.5px] font-medium">{p.name}</p>
                <p className="text-[13px] text-a-muted">{formatPrice(p.price)}</p>
                <Button tone="ghost" className="mt-1 -ml-3" onClick={() => remove(p.id)}>Remove</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Shows whether this browser's lists have reached the account yet. */
function SyncNote() {
  const sync = useCustomer((s) => s.sync);
  if (sync === 'saving') return <p role="status" className="mb-3 text-[13px] text-a-muted">Saving to your account…</p>;
  if (sync === 'error') return <p role="alert" className="mb-3 text-[13px] text-a-danger">Could not reach your account. Your lists are still kept in this browser; we will try again next time you sign in.</p>;
  if (sync === 'saved') return <p role="status" data-testid="sync-saved" className="mb-3 text-[13px] text-a-ok">Saved to your account</p>;
  return null;
}

function Looks() {
  const saved = useLook((s) => s.saved);
  const del = useLook((s) => s.deleteLook);
  return (
    <>
      <PageHeader title="Saved looks" sub="Looks you styled in Build Your Look, kept in your account." />
      <SyncNote />
      {!saved.length ? <Empty title="No saved looks yet">Style a look in Build Your Look and press Save Look.</Empty> : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="account-looks">
          {saved.map((l) => {
            const pieces = Object.values(l.look).map((id) => id && getProduct(id)).filter((p): p is NonNullable<ReturnType<typeof getProduct>> => !!p);
            return (
              <li key={l.id} className="a-card p-4">
                <p className="text-[14px] font-medium">{l.name}</p>
                <div className="mt-2 flex gap-2">{pieces.map((p) => <img key={p.id} src={asset(p.thumb)} alt={p.name} title={p.name} className="h-14 w-14 rounded-lg object-cover" loading="lazy" />)}</div>
                <p className="mt-2 text-[13px] text-a-muted">{pieces.length} pieces · {formatPrice(pieces.reduce((n, p) => n + p.price, 0))}</p>
                <div className="mt-2 flex gap-1.5">
                  <a href="#studio" onClick={() => useLook.getState().restore(l.look)} className="inline-flex min-h-10 items-center rounded-full border border-a-border px-4 text-[13px] hover:border-a-accent">Open in Build Your Look</a>
                  <Button tone="ghost" onClick={() => del(l.id)}>Delete</Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function Notifications({ api }: { api: CustomerApi }) {
  const c = useCustomer((s) => s.customer)!;
  const toast = useToast();
  async function set(patch: Partial<CustomerPrefs>) {
    const p = { ...prefsOf(c), ...patch };
    try {
      await api.updateProfile(p);
      useCustomer.setState({ customer: { ...c, ...p } });
      toast('ok', 'Preferences saved');
    } catch (x) {
      toast('error', (x as Error).message);
    }
  }
  return (
    <>
      <PageHeader title="Notifications" sub="Order messages are about your purchases only. Offers are never sent unless you turn them on." />
      <Card>
        <div className="grid max-w-[560px] gap-5">
          <Toggle label="Order updates by email" hint="Confirmation, shipping and delivery of your orders" checked={c.order_updates_email} onChange={(v) => set({ order_updates_email: v })} />
          <Toggle label="Offers and new collections by email" checked={c.marketing_email} onChange={(v) => set({ marketing_email: v })} />
          <Toggle label="Offers on WhatsApp" checked={c.marketing_whatsapp} onChange={(v) => set({ marketing_whatsapp: v })} />
        </div>
      </Card>
    </>
  );
}

function Privacy({ api }: { api: CustomerApi }) {
  const c = useCustomer((s) => s.customer)!;
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState<string>('');
  return (
    <>
      <PageHeader title="Privacy" sub="See what we keep about you, or ask us to delete your account." />
      <div className="grid gap-4">
        <Card title="Your data">
          <p className="text-[13.5px] text-a-muted">Your profile, addresses, wishlist, saved looks and orders.</p>
          <Button className="mt-3" onClick={() => api.myData().then((d) => setData(JSON.stringify(d, null, 2)), (x) => toast('error', (x as Error).message))}>Show my data</Button>
          {data && <pre className="mt-3 max-h-72 overflow-auto rounded-xl bg-a-raised p-3 text-[12px] break-all whitespace-pre-wrap" data-testid="my-data">{data}</pre>}
        </Card>
        <Card title="Delete my account">
          {c.deletion_requested_at ? (
            <p role="status" className="text-[13.5px]">Deletion requested on {new Date(c.deletion_requested_at).toLocaleDateString('en-IN')}. The store will contact you to confirm, and tell you about any order records it has to keep.</p>
          ) : (
            <>
              <p className="text-[13.5px] text-a-muted">The store reviews the request and removes your account. Some order records, such as invoices, may have to be kept for accounts; the store will tell you what is kept.</p>
              <Button className="mt-3" tone="danger" onClick={async () => {
                if (!(await confirm({ title: 'Request account deletion?', body: 'You can keep using your account until the store completes the request.', confirm: 'Request deletion', danger: true }))) return;
                try {
                  await api.requestDeletion();
                  useCustomer.setState({ customer: { ...c, deletion_requested_at: new Date().toISOString() } });
                  toast('ok', 'Request sent');
                } catch (x) {
                  toast('error', (x as Error).message);
                }
              }}>Request deletion</Button>
            </>
          )}
        </Card>
      </div>
    </>
  );
}

function Support() {
  const site = useSiteSettings();
  const contact = contactOf(site.content);
  // no personal details in the link: only a greeting
  const number = storeWhatsApp(site.content);
  const wa = number ? chatLink(number, `Hello ${site.name}, I need help with my account.`) : null;
  return (
    <>
      <PageHeader title="Help & support" />
      <Card>
        <ul className="grid gap-3 text-[14px]">
          {wa && <li><a href={wa} target="_blank" rel="noreferrer" className="text-a-accent underline-offset-4 hover:underline">Chat on WhatsApp</a></li>}
          <li>Email: <a href={`mailto:${contact.email}`} className="text-a-accent">{contact.email}</a> ({contact.email})</li>
          <li>Phone: {contact.phone}</li>
          <li className="text-a-muted">{contact.hours}</li>
        </ul>
      </Card>
    </>
  );
}
