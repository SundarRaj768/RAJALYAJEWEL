import type { ComponentType } from 'react';
import {
  BarChart3, Boxes, GalleryHorizontal, ChevronRight, CircleCheck, CreditCard, Eye, FolderTree, Gem, ImageOff, Mail, MessageSquareQuote, Package, PackageOpen,
  PackageX, PencilLine, Plus, Receipt, ShoppingBag, Star, Ticket, TriangleAlert, Truck, Type, Undo2, Users,
} from 'lucide-react';
import { gem } from '../../utils/gems';
import { InstallApp } from '../../pwa/InstallApp';
import { ORDER_STATUS_LABEL } from '../../domain/orders';
import type { Capability } from '../../domain/rules';
import { STATUS_TONE as ORDER_TONE } from '../../checkout/OrderPage';
import { href, go, useApi, useSession } from '../session';
import { Badge, Button, Card, Empty, ErrorNote, PageHeader, Skeleton, STATUS_TONE, TXN_LABEL, useLoad, when } from '../ui';

type Icon = ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }>;

/** A small gem-coloured icon square. */
function IconChip({ icon: I, i, size = 'md' }: { icon: Icon; i: number; size?: 'sm' | 'md' }) {
  const g = gem(i);
  const box = size === 'sm' ? 'h-8 w-8 rounded-[10px]' : 'h-10 w-10 rounded-xl';
  return (
    <span className={`grid shrink-0 place-items-center text-white shadow-[0_6px_14px_-8px_currentColor] ${box}`} style={{ background: `linear-gradient(135deg, ${g.c}, ${g.deep})`, color: g.deep }}>
      <span className="text-white"><I size={size === 'sm' ? 15 : 18} strokeWidth={2} aria-hidden /></span>
    </span>
  );
}

const QUICK: { label: string; to: string; id?: string; icon: Icon; cap: Capability }[] = [
  { label: 'Add product', to: 'products', id: 'new', icon: Plus, cap: 'catalogue.write' },
  { label: 'Orders', to: 'orders', icon: Receipt, cap: 'orders.read' },
  { label: 'Products', to: 'products', icon: Gem, cap: 'catalogue.read' },
  { label: 'Stock', to: 'inventory', icon: Boxes, cap: 'catalogue.read' },
  { label: 'Banners', to: 'banners', icon: GalleryHorizontal, cap: 'catalogue.read' },
  { label: 'Messages', to: 'messages', icon: Mail, cap: 'orders.manage' },
  { label: 'Payments & delivery', to: 'checkout', icon: ShoppingBag, cap: 'catalogue.read' },
  { label: 'Coupons', to: 'coupons', icon: Ticket, cap: 'catalogue.read' },
  { label: 'Reviews', to: 'reviews', icon: MessageSquareQuote, cap: 'catalogue.read' },
  { label: 'Returns', to: 'returns', icon: Undo2, cap: 'orders.read' },
  { label: 'Reports', to: 'reports', icon: BarChart3, cap: 'orders.read' },
  { label: 'Website text', to: 'content', icon: Type, cap: 'catalogue.read' },
  { label: 'Staff', to: 'users', icon: Users, cap: 'users.manage' },
];

export default function Dashboard() {
  const api = useApi();
  const { can, user } = useSession();
  const { data: m, error, loading, reload } = useLoad(() => api.dashboard(), []);
  const seesOrders = can('orders.read');
  const open = useLoad(() => (seesOrders ? api.listOrders({ status: 'open', page: 1, pageSize: 100 }) : Promise.resolve({ rows: [], total: 0 })), [seesOrders]);
  const recent = useLoad(() => (seesOrders ? api.listOrders({ page: 1, pageSize: 5 }) : Promise.resolve({ rows: [], total: 0 })), [seesOrders]);

  const rows = open.data?.rows ?? [];
  const todo = [
    { label: 'payments to check', n: rows.filter((o) => o.payment_status === 'pending_verification').length, to: 'orders', icon: CreditCard },
    { label: 'waiting for payment', n: rows.filter((o) => o.status === 'pending_payment' && o.payment_status === 'unpaid').length, to: 'orders', icon: Receipt },
    { label: 'to pack', n: rows.filter((o) => o.status === 'confirmed').length, to: 'orders', icon: PackageOpen },
    { label: 'to ship', n: rows.filter((o) => o.status === 'packed').length, to: 'orders', icon: Truck },
    { label: 'low on stock', n: m?.lowStock ?? 0, to: 'inventory', icon: TriangleAlert },
    { label: 'out of stock', n: m?.outOfStock ?? 0, to: 'inventory', icon: PackageX },
    { label: 'without a main photo', n: m?.missingImages ?? 0, to: 'products', icon: ImageOff },
  ].filter((t) => t.n > 0);

  const stats = m
    ? [
        { label: 'Total products', value: m.totalProducts, to: 'products', icon: Package },
        { label: 'On the website', value: m.active, to: 'products', icon: Eye },
        { label: 'Drafts', value: m.draft, to: 'products', icon: PencilLine },
        { label: 'Units available', value: m.availableStock, to: 'inventory', icon: Boxes },
        { label: 'Low stock', value: m.lowStock, to: 'inventory', icon: TriangleAlert, warn: m.lowStock > 0 },
        { label: 'Out of stock', value: m.outOfStock, to: 'inventory', icon: PackageX, warn: m.outOfStock > 0 },
        { label: 'Featured', value: m.featured, to: 'products', icon: Star },
        { label: 'Categories', value: m.categories, to: 'categories', icon: FolderTree },
      ]
    : [];
  const maxCat = Math.max(1, ...(m?.byCategory.map((c) => c.count) ?? [1]));
  const first = (user?.full_name || '').trim().split(/\s+/)[0];
  const today = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date());

  return (
    <>
      <PageHeader
        title="Dashboard"
        sub={`${first ? `Vanakkam, ${first} · ` : ''}${today}. Sales and revenue are not tracked yet, so none are shown.`}
        actions={<>
          <InstallApp tone="light" label="Install admin app" appName="RK Admin" icon="/icons/rk-admin-192.png" />
          {can('catalogue.write') && <Button tone="primary" icon={<Plus size={16} />} onClick={() => go('products', 'new')}>Add product</Button>}
        </>}
      />
      {error && <ErrorNote message={error} onRetry={reload} />}

      {/* what needs doing now */}
      <section aria-labelledby="todo-title" className="mb-5" data-testid="dash-todo">
        <h2 id="todo-title" className="mb-2 text-[12px] font-bold tracking-[0.14em] text-a-muted uppercase">Needs your attention</h2>
        {(loading && !m) || open.loading ? (
          <div className="flex gap-2"><Skeleton className="h-11 w-44 rounded-full" /><Skeleton className="h-11 w-36 rounded-full" /></div>
        ) : todo.length === 0 ? (
          <p className="a-card inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-[13.5px]"><CircleCheck size={18} className="text-a-ok" aria-hidden="true" /> All caught up. Nothing needs you right now.</p>
        ) : (
          <ul className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
            {todo.map((t, i) => (
              <li key={t.label} className="shrink-0">
                <a href={href(t.to)} className="a-card flex items-center gap-2.5 rounded-full py-1.5 pr-4 pl-1.5 text-[13.5px] hover:text-a-accent" style={{ animationDelay: `${i * 40}ms` }}>
                  <IconChip icon={t.icon} i={i + 1} size="sm" />
                  <b className="text-[17px] leading-none font-bold tabular-nums">{t.n}</b>
                  <span>{t.label}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* shortcuts: small icons, like a phone's home screen */}
      <section aria-labelledby="quick-title" className="mb-5">
        <h2 id="quick-title" className="mb-2 text-[12px] font-bold tracking-[0.14em] text-a-muted uppercase">Quick actions</h2>
        <ul className="a-card grid grid-cols-4 gap-x-1 gap-y-3 p-3 sm:grid-cols-6 lg:grid-cols-13" data-testid="dash-quick">
          {QUICK.filter((q) => can(q.cap)).map((q, i) => (
            <li key={q.label}>
              <a href={href(q.to, q.id)} className="group flex flex-col items-center gap-1.5 rounded-xl px-1 py-1.5 text-center transition hover:bg-a-raised">
                <span className="transition-transform duration-300 group-hover:-translate-y-0.5 group-active:scale-95"><IconChip icon={q.icon} i={i} /></span>
                <span className="text-[11.5px] leading-tight text-a-text">{q.label}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      {/* catalogue and stock numbers */}
      <section aria-labelledby="stats-title">
        <h2 id="stats-title" className="mb-2 text-[12px] font-bold tracking-[0.14em] text-a-muted uppercase">Catalogue &amp; stock</h2>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          {loading && !m
            ? Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-[64px]" />)
            : stats.map((t, i) => {
                const g = gem(i);
                return (
                  <a key={t.label} href={href(t.to)} className="a-card flex items-center gap-3 p-3" style={{ ['--jc' as string]: `linear-gradient(90deg, ${g.deep}, ${g.c})`, ['--jc-solid' as string]: g.c, animationDelay: `${i * 40}ms` }}>
                    <IconChip icon={t.icon} i={i} size="sm" />
                    <span className="min-w-0">
                      <span className={`block text-[21px] leading-none font-bold tabular-nums ${t.warn ? 'text-a-warn' : ''}`}>{t.value.toLocaleString('en-IN')}</span>
                      <span className="mt-0.5 block truncate text-[12px] text-a-muted">{t.label}</span>
                    </span>
                  </a>
                );
              })}
        </div>
      </section>

      {m && (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          {seesOrders && (
            <Card title="Latest orders" actions={<a href={href('orders')} className="text-[13px] text-a-accent">All orders</a>}>
              {!recent.data?.rows.length ? (
                <Empty title="No orders yet">New orders show here as soon as they are placed.</Empty>
              ) : (
                <ul className="divide-y divide-a-border" data-testid="dash-orders">
                  {recent.data.rows.map((o) => (
                    <li key={o.id}>
                      <a href={href('orders')} className="flex items-center gap-3 py-2.5 text-[13.5px] hover:text-a-accent">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{o.order_number} · {o.contact_name}</span>
                          <span className="block text-[12px] text-a-muted">{when(o.placed_at)} · {o.items} {o.items === 1 ? 'piece' : 'pieces'}</span>
                        </span>
                        <Badge tone={ORDER_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                        <ChevronRight size={16} className="shrink-0 text-a-muted" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          <Card title="Recently updated products">
            {m.recentProducts.length === 0 ? (
              <Empty title="Nothing yet" />
            ) : (
              <ul className="divide-y divide-a-border">
                {m.recentProducts.map((p) => (
                  <li key={p.id}>
                    <a href={href('products', p.id)} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px] hover:text-a-accent">
                      <span className="truncate">{p.name}</span>
                      <span className="flex shrink-0 items-center gap-2"><Badge tone={STATUS_TONE[p.status]}>{p.status}</Badge><span className="hidden text-[12px] text-a-muted sm:inline">{when(p.updated_at)}</span></span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Products by category">
            {m.byCategory.length === 0 ? (
              <Empty title="No categories yet" />
            ) : (
              <ul className="space-y-2.5" aria-label="Products per category">
                {m.byCategory.map((c, ci) => (
                  <li key={c.name} className="grid grid-cols-[110px_1fr_32px] items-center gap-3 text-[13px]">
                    <span className="truncate">{c.name}</span>
                    <span className="h-2.5 overflow-hidden rounded-full bg-a-raised">
                      <span className="block h-full rounded-full" style={{ width: `${(c.count / maxCat) * 100}%`, background: `linear-gradient(90deg, ${gem(ci).deep}, ${gem(ci).c})` }} />
                    </span>
                    <span className="text-right tabular-nums text-a-muted">{c.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Latest stock movements" actions={<a href={href('inventory')} className="text-[13px] text-a-accent">Open inventory</a>}>
            {m.recentTransactions.length === 0 ? (
              <Empty title="No stock movements yet" />
            ) : (
              <ul className="divide-y divide-a-border text-[13px]">
                {m.recentTransactions.slice(0, 6).map((t) => (
                  <li key={t.id} className="flex items-center gap-3 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{t.product_name}</span>
                      <span className="block text-[12px] text-a-muted">{TXN_LABEL[t.txn_type] ?? t.txn_type} · {when(t.created_at)}</span>
                    </span>
                    <span className={`tabular-nums font-medium ${t.quantity < 0 ? 'text-a-danger' : 'text-a-ok'}`}>{t.quantity > 0 ? `+${t.quantity}` : t.quantity}</span>
                    <span className="w-14 text-right text-[12px] text-a-muted tabular-nums">{t.on_hand_after} left</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
