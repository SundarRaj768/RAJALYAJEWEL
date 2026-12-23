import { gem } from '../utils/gems';
import { AnimatePresence, motion } from 'framer-motion';
import { Suspense, lazy, useEffect, useState } from 'react';
import { TRYON } from '../config/features';
import type { ComponentType } from 'react';
import {
  Boxes, ExternalLink, FileSpreadsheet, FolderTree, Gem, History, Images, KeyRound, Layers, LayoutDashboard, LogOut, Menu, Moon, Palette, Receipt, ShoppingBag, Mail, Ticket, MessageSquareQuote, Undo2, BarChart3, GalleryHorizontal, ScanFace,
  PanelLeftClose, PanelLeftOpen, Store, Sun, Tag, Type, UserRound, Users, Wand2, X,
} from 'lucide-react';
import { backendMode } from '../api';
import { ROLE_LABEL } from '../domain/rules';
import type { Capability } from '../domain/rules';
import { Login, SetPassword } from './Login';
import { SessionProvider, href, useSession, useRoute } from './session';
import { Button, FeedbackProvider, Modal, Skeleton, TextInput, useToast } from './ui';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Products = lazy(() => import('./pages/Products'));
const ProductEditor = lazy(() => import('./pages/ProductEditor'));
const Categories = lazy(() => import('./pages/Categories'));
const Collections = lazy(() => import('./pages/Collections'));
const Pricing = lazy(() => import('./pages/Pricing'));
const Inventory = lazy(() => import('./pages/Inventory'));
const UsersPage = lazy(() => import('./pages/Users'));
const Audit = lazy(() => import('./pages/Audit'));
const Branding = lazy(() => import('./pages/Branding'));
const Media = lazy(() => import('./pages/Media'));
const Models = lazy(() => import('./pages/Models'));
const PlacementStudio = lazy(() => import('./pages/PlacementStudio'));
const ShowroomPage = lazy(() => import('./pages/Showroom'));
const Content = lazy(() => import('./pages/Content'));
const ImportExport = lazy(() => import('./pages/ImportExport'));
const CheckoutPage = lazy(() => import('./pages/Checkout'));
const OrdersPage = lazy(() => import('./pages/Orders'));
const MessagesPage = lazy(() => import('./pages/Messages'));
const CouponsPage = lazy(() => import('./pages/Coupons'));
const BannersPage = lazy(() => import('./pages/Banners'));
const ReviewsPage = lazy(() => import('./pages/Reviews'));
const ReturnsPage = lazy(() => import('./pages/Returns'));
const ReportsPage = lazy(() => import('./pages/Reports'));
const TryOnPage = lazy(() => import('./pages/TryOnAssets'));

interface NavItem { key: string; label: string; icon: ComponentType<{ size?: number }>; cap: Capability }
const NAV: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, cap: 'catalogue.read' },
  { key: 'orders', label: 'Orders', icon: Receipt, cap: 'orders.read' },
  { key: 'messages', label: 'Customer messages', icon: Mail, cap: 'orders.manage' },
  { key: 'products', label: 'Products', icon: Gem, cap: 'catalogue.read' },
  { key: 'categories', label: 'Categories', icon: FolderTree, cap: 'catalogue.read' },
  { key: 'banners', label: 'Banners', icon: GalleryHorizontal, cap: 'catalogue.read' },
  { key: 'collections', label: 'Collections', icon: Layers, cap: 'catalogue.read' },
  { key: 'pricing', label: 'Pricing', icon: Tag, cap: 'catalogue.read' },
  { key: 'inventory', label: 'Inventory', icon: Boxes, cap: 'catalogue.read' },
  { key: 'media', label: 'Media library', icon: Images, cap: 'catalogue.read' },
  { key: 'models', label: 'Brand models', icon: UserRound, cap: 'catalogue.read' },
  { key: 'studio', label: 'Placement Studio', icon: Wand2, cap: 'catalogue.read' },
  { key: 'tryon', label: 'Try-On Assets', icon: ScanFace, cap: 'catalogue.read' },
  { key: 'showroom', label: 'Showroom', icon: Store, cap: 'catalogue.read' },
  { key: 'content', label: 'Website content', icon: Type, cap: 'catalogue.read' },
  { key: 'branding', label: 'Branding & theme', icon: Palette, cap: 'catalogue.read' },
  { key: 'import', label: 'Import & export', icon: FileSpreadsheet, cap: 'catalogue.read' },
  { key: 'checkout', label: 'Checkout', icon: ShoppingBag, cap: 'catalogue.read' },
  { key: 'coupons', label: 'Coupons', icon: Ticket, cap: 'catalogue.read' },
  { key: 'reviews', label: 'Reviews', icon: MessageSquareQuote, cap: 'catalogue.read' },
  { key: 'returns', label: 'Returns', icon: Undo2, cap: 'orders.read' },
  { key: 'reports', label: 'Reports', icon: BarChart3, cap: 'orders.read' },
  { key: 'users', label: 'Users & roles', icon: Users, cap: 'users.manage' },
  { key: 'audit', label: 'Audit log', icon: History, cap: 'audit.read' },
];

const MODE_KEY = 'ai-admin-mode';
const COLLAPSE_KEY = 'ai-admin-collapsed';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

export default function AdminApp() {
  const [mode, setMode] = useState<'light' | 'dark'>(() => (read(MODE_KEY) === 'dark' ? 'dark' : 'light'));
  useEffect(() => {
    document.title = 'Rajalya Jewel Admin';
    const meta = document.querySelector('meta[name="robots"]') ?? Object.assign(document.head.appendChild(document.createElement('meta')), { name: 'robots' });
    meta.setAttribute('content', 'noindex, nofollow');
  }, []);
  return (
    <div className="admin-root" data-mode={mode}>
      <SessionProvider>
        <FeedbackProvider>
          <Gate mode={mode} onMode={(m) => { setMode(m); write(MODE_KEY, m); }} />
        </FeedbackProvider>
      </SessionProvider>
    </div>
  );
}

function Gate({ mode, onMode }: { mode: 'light' | 'dark'; onMode: (m: 'light' | 'dark') => void }) {
  const { ready, user } = useSession();
  const toast = useToast();
  const [resetting, setResetting] = useState(() => new URLSearchParams(window.location.search).has('reset'));
  if (!ready) return <div className="grid min-h-svh place-items-center text-a-muted" role="status">Loading…</div>;
  if (!user) return <Login />;
  if (resetting) {
    return (
      <SetPassword
        onDone={() => {
          window.history.replaceState(null, '', `${window.location.pathname}#/admin`);
          setResetting(false);
          toast('ok', 'Password updated');
        }}
      />
    );
  }
  if (!user.is_active || !user.role) {
    return (
      <div className="grid min-h-svh place-items-center p-6 text-center">
        <div className="a-card max-w-[420px] p-6">
          <h1 className="font-serif text-[28px]">No admin access</h1>
          <p className="mt-2 text-[13.5px] text-a-muted">This account is signed in but has no active staff role. Ask the owner to assign one.</p>
          <SignOut className="mt-4" />
        </div>
      </div>
    );
  }
  return <Shell mode={mode} onMode={onMode} />;
}

function SignOut({ className = '' }: { className?: string }) {
  const { api } = useSession();
  return (
    <Button tone="ghost" icon={<LogOut size={15} />} className={`whitespace-nowrap ${className}`} aria-label="Sign out" onClick={() => void api?.signOut()}>
      <span className="hidden sm:inline">Sign out</span>
    </Button>
  );
}

function Shell({ mode, onMode }: { mode: 'light' | 'dark'; onMode: (m: 'light' | 'dark') => void }) {
  const { user, can } = useSession();
  const route = useRoute();
  const [collapsed, setCollapsed] = useState(() => read(COLLAPSE_KEY) === '1');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  useEffect(() => setMobileOpen(false), [route.section, route.id]);
  // phone menu: the page behind stays still, and Escape or the back of the drawer closes it
  useEffect(() => {
    if (!mobileOpen) return;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { html.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [mobileOpen]);
  // with model try-on off, its three pages leave the menu
  const items = NAV.filter((n) => can(n.cap) && (TRYON || !['models', 'studio', 'tryon'].includes(n.key)));
  const allowed = items.some((n) => n.key === route.section);

  // one menu for the side bar and one for the phone drawer: each has its own sliding highlight
  const renderNav = (where: 'side' | 'drawer') => {
    const slim = where === 'side' && collapsed;
    const close = where === 'drawer' ? () => setMobileOpen(false) : undefined;
    return (
    <nav aria-label="Admin" className="flex min-h-full flex-col gap-1 p-3">
      <a href={href('dashboard')} onClick={close} className={`mb-3 flex items-center gap-2 px-2 py-2 ${slim ? 'justify-center' : ''}`}>
        <span className="grid h-9 w-9 place-items-center rounded-xl text-white shadow-md" style={{ background: 'var(--j-grad)' }}><Gem size={18} /></span>
        {!slim && <span className="font-serif text-[20px] leading-none">Rajalya Jewel<span className="block text-[10.5px] tracking-[0.2em] text-a-muted uppercase">Admin</span></span>}
      </a>
      {items.map(({ key, label, icon: Icon }, i) => {
        const active = route.section === key;
        const g = gem(i);
        return (
          <a
            key={key}
            href={href(key)}
            onClick={close}
            aria-current={active ? 'page' : undefined}
            title={slim ? label : undefined}
            className={`group relative isolate flex items-center gap-3 rounded-xl px-2 text-[13.5px] transition-colors [-webkit-tap-highlight-color:transparent] ${where === 'drawer' ? 'min-h-12' : 'min-h-10'} ${slim ? 'justify-center' : ''} ${active ? 'font-semibold text-white' : 'text-a-text/80 hover:text-a-text'}`}
          >
            {active && <motion.span layoutId={`admin-nav-active-${where}`} className="absolute inset-0 -z-10 rounded-xl" style={{ background: `linear-gradient(120deg, ${g.deep}, ${g.c})`, boxShadow: `0 10px 22px -12px ${g.c}` }} transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
            {!active && <span className="absolute inset-0 -z-10 rounded-xl opacity-0 transition-opacity group-hover:opacity-100" style={{ background: `${g.c}14` }} />}
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6"
              style={active ? { background: 'rgb(255 255 255 / 0.22)', color: '#fff' } : { background: `${g.c}1f`, color: g.deep }}>
              <Icon size={16} />
            </span>
            {!slim && <span className="truncate transition-transform duration-300 group-hover:translate-x-0.5">{label}</span>}
          </a>
        );
      })}
      {where === 'side' && <div className="mt-auto pt-3">
        <button
          type="button"
          onClick={() => { setCollapsed(!collapsed); write(COLLAPSE_KEY, collapsed ? '0' : '1'); }}
          className={`hidden min-h-10 w-full items-center gap-3 rounded-xl px-3 text-[13px] text-a-muted hover:bg-a-raised lg:flex ${collapsed ? 'justify-center' : ''}`}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={17} /> : <><PanelLeftClose size={17} /> Collapse</>}
        </button>
      </div>}
    </nav>
    );
  };

  return (
    <div className="flex min-h-svh">
      <aside className={`sticky top-0 hidden h-svh shrink-0 overflow-y-auto overscroll-contain border-r border-a-border bg-a-surface/80 backdrop-blur lg:block ${collapsed ? 'w-[76px]' : 'w-[248px]'}`}>{renderNav('side')}</aside>
      <AnimatePresence>
        {mobileOpen && (
          <motion.div key="drawer" className="fixed inset-0 z-40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <div aria-hidden="true" className="absolute inset-0 bg-black/35 backdrop-blur-[2px]" onClick={() => setMobileOpen(false)} />
            <motion.aside
              role="dialog" aria-modal="true" aria-label="Admin menu"
              className="absolute inset-y-0 left-0 w-[min(290px,84vw)] overflow-y-auto overscroll-contain bg-a-surface pb-[env(safe-area-inset-bottom)] shadow-2xl"
              initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'tween', duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              data-testid="admin-drawer"
            >
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close menu" className="absolute top-3 right-3 z-10 grid h-10 w-10 place-items-center rounded-full text-a-muted hover:bg-a-raised"><X size={19} /></button>
              {renderNav('drawer')}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-a-border bg-a-surface/85 px-4 py-2.5 backdrop-blur md:px-6">
          <button type="button" className="grid h-10 w-10 place-items-center rounded-full text-a-muted hover:bg-a-raised lg:hidden" aria-label="Open menu" onClick={() => setMobileOpen(true)}><Menu size={19} /></button>
          {backendMode === 'demo' && <span className="truncate rounded-full bg-a-accent-soft px-3 py-1 text-[11.5px] font-medium whitespace-nowrap text-a-accent">Demo data<span className="hidden sm:inline"> · this browser only</span></span>}
          <span className="ml-auto hidden text-right text-[12.5px] leading-tight sm:block">
            {user!.full_name || user!.email}
            <span className="block text-a-muted">{ROLE_LABEL[user!.role!]}</span>
          </span>
          <button type="button" className="grid h-10 w-10 place-items-center rounded-full text-a-muted hover:bg-a-raised" aria-label={mode === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={() => onMode(mode === 'dark' ? 'light' : 'dark')}>
            {mode === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button type="button" className="grid h-10 w-10 place-items-center rounded-full text-a-muted hover:bg-a-raised" aria-label="Change password" title="Change password" onClick={() => setPwOpen(true)}><KeyRound size={17} /></button>
          <a href="/" target="_blank" rel="noopener" className="grid h-10 w-10 place-items-center rounded-full text-a-muted hover:bg-a-raised" aria-label="Open the website in a new tab"><ExternalLink size={17} /></a>
          <SignOut />
        </header>
        <ChangePassword open={pwOpen} onClose={() => setPwOpen(false)} />
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 md:px-8">
          <Suspense fallback={<div className="space-y-3"><Skeleton className="h-10 w-64" /><Skeleton className="h-64" /></div>}>
            {!allowed ? <NoAccess /> : <Page section={route.section} id={route.id} />}
          </Suspense>
        </main>
      </div>
    </div>
  );
}

function Page({ section, id }: { section: string; id?: string }) {
  switch (section) {
    case 'dashboard': return <Dashboard />;
    case 'products': return id ? <ProductEditor id={id} /> : <Products />;
    case 'categories': return <Categories />;
    case 'collections': return <Collections />;
    case 'pricing': return <Pricing />;
    case 'inventory': return <Inventory />;
    case 'branding': return <Branding />;
    case 'media': return <Media />;
    case 'models': return <Models />;
    case 'studio': return <PlacementStudio id={id} />;
    case 'showroom': return <ShowroomPage />;
    case 'content': return <Content />;
    case 'import': return <ImportExport />;
    case 'checkout': return <CheckoutPage />;
    case 'orders': return <OrdersPage />;
    case 'messages': return <MessagesPage />;
    case 'coupons': return <CouponsPage />;
    case 'banners': return <BannersPage />;
    case 'reviews': return <ReviewsPage />;
    case 'returns': return <ReturnsPage />;
    case 'reports': return <ReportsPage />;
    case 'tryon': return <TryOnPage />;
    case 'users': return <UsersPage />;
    case 'audit': return <Audit />;
    default: return <NoAccess />;
  }
}

function NoAccess() {
  return (
    <div className="a-card mx-auto mt-10 max-w-[460px] p-6 text-center">
      <h1 className="font-serif text-[28px]">Not available</h1>
      <p className="mt-2 text-[13.5px] text-a-muted">This page does not exist or your role cannot open it.</p>
      <a href={href('dashboard')} className="mt-4 inline-block text-[13.5px] text-a-accent underline-offset-4 hover:underline">Go to the dashboard</a>
    </div>
  );
}

function ChangePassword({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { api } = useSession();
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    if (pw.length < 10) return setErr('Use at least 10 characters');
    if (pw !== pw2) return setErr('The two passwords do not match');
    setBusy(true);
    setErr('');
    try {
      await api!.updatePassword(pw);
      toast('ok', 'Password changed');
      setPw('');
      setPw2('');
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open={open} title="Change password" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button tone="primary" busy={busy} onClick={save}>Save password</Button></>}>
      <div className="grid gap-4">
        <TextInput label="New password" type="password" autoComplete="new-password" hint="At least 10 characters" value={pw} onChange={(e) => setPw(e.target.value)} />
        <TextInput label="Repeat new password" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {err && <p role="alert" className="text-[13px] text-a-danger">{err}</p>}
      </div>
    </Modal>
  );
}
