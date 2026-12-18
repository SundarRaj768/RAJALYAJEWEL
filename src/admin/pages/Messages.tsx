import { useState } from 'react';
import { Mail, MessageCircle } from 'lucide-react';
import type { MessageRow } from '../../api';
import { istDateTime } from '../../domain/orders';
import type { AdminOrder } from '../../domain/orders';
import { composeMessage, mailtoLink, NOTIFICATION_LABEL, whatsappLink } from '../../domain/shipping';
import type { OrderNotification } from '../../domain/shipping';
import { useSiteSettings } from '../../state/siteSettings';
import { useApi, useSession } from '../session';
import { Badge, Button, Card, Empty, ErrorNote, PageHeader, Pagination, Select, TableSkeleton, useLoad, useToast } from '../ui';

const PAGE = 20;

/** Open the message in the store's own email or WhatsApp, then mark it sent. Nothing is sent automatically. */
export function MessageActions({ n, order, siteUrl, onDone }: { n: OrderNotification; order: AdminOrder; siteUrl: string | null; onDone: () => void }) {
  const api = useApi();
  const toast = useToast();
  const shop = useSiteSettings((s) => s.name);
  const [via, setVia] = useState<'email' | 'whatsapp' | null>(null);
  const [busy, setBusy] = useState(false);
  const m = composeMessage(n.kind, order, shop, siteUrl);
  async function done() {
    setBusy(true);
    try {
      await api.markMessageSent(n.id, via ?? 'other');
      toast('ok', 'Marked as sent');
      onDone();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <a href={mailtoLink(order.contact.email, m)} onClick={() => setVia('email')} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-a-border px-3 text-[12.5px] hover:border-a-accent" data-testid="msg-email">
        <Mail size={14} /> Email
      </a>
      <a href={whatsappLink(order.contact.phone, m)} target="_blank" rel="noreferrer" onClick={() => setVia('whatsapp')} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-a-border px-3 text-[12.5px] hover:border-a-accent" data-testid="msg-whatsapp">
        <MessageCircle size={14} /> WhatsApp
      </a>
      <Button tone="ghost" busy={busy} onClick={done} data-testid="msg-done">Mark sent</Button>
      <details className="w-full text-[12.5px]">
        <summary className="cursor-pointer text-a-muted">Preview message</summary>
        <pre className="mt-1 rounded-xl bg-a-raised p-2 whitespace-pre-wrap" data-testid="msg-preview">{m.body}</pre>
      </details>
    </div>
  );
}

export function OrderMessages({ order, siteUrl, onChanged }: { order: AdminOrder; siteUrl: string | null; onChanged: () => void }) {
  if (!order.notifications?.length) return null;
  return (
    <section className="rounded-2xl border border-a-border p-4" data-testid="order-messages">
      <h3 className="mb-1 font-medium">Messages to the customer</h3>
      <p className="mb-2 text-[12.5px] text-a-muted">Sent from your own email or WhatsApp. Automatic sending needs an email or WhatsApp service, which is not set up.</p>
      <ul className="grid gap-3">
        {order.notifications.map((n) => (
          <li key={n.id} className="grid gap-1.5 border-t border-a-border pt-2 first:border-0 first:pt-0">
            <p className="flex flex-wrap items-center gap-2">
              <b className="font-medium">{NOTIFICATION_LABEL[n.kind]}</b>
              <Badge tone={n.status === 'queued' ? 'warn' : n.status === 'sent' ? 'ok' : 'neutral'}>
                {n.status === 'queued' ? 'To send' : n.status === 'sent' ? `Sent${n.sent_via ? ` by ${n.sent_via}` : ''}` : 'Customer turned off order emails'}
              </Badge>
              <span className="text-[12px] text-a-muted">{istDateTime(n.created_at)}</span>
            </p>
            {n.status === 'queued' && <MessageActions n={n} order={order} siteUrl={siteUrl} onDone={onChanged} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Automatic order emails: on/off, anything waiting or stuck, and a test email for the owner. */
function EmailCard() {
  const api = useApi();
  const toast = useToast();
  const { user } = useSession();
  const st = useLoad(() => api.emailStatus(), []);
  const [busy, setBusy] = useState(false);
  async function test() {
    setBusy(true);
    try {
      const to = await api.emailTest();
      toast('ok', `Test email sent to ${to}. Check the inbox (and spam) in a minute.`);
      st.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const s = st.data;
  return (
    <Card className="mb-5" title="Automatic order emails" actions={s && <Badge tone={s.enabled ? 'ok' : 'neutral'}>{s.enabled ? 'On' : 'Not set up'}</Badge>}>
      <div className="grid gap-2 text-[13.5px]" data-testid="email-card">
        <p className="text-a-muted">
          {s?.enabled
            ? 'Shoppers get an email when they order and at every update shown on their order page; you get one for each new order. Sent from your store Gmail through its free SMTP.'
            : 'Once your store Gmail is connected, shoppers get an email when they order and at every update, and you get one for each new order. Until then, use the messages below.'}
        </p>
        {s && (s.queued > 0 || s.failed > 0) && <p>{s.queued} waiting{s.failed ? ` · ${s.failed} could not be sent` : ''}{s.last_error ? ` · Last error: ${s.last_error}` : ''}</p>}
        {user?.role === 'owner' && s?.enabled && <div><Button busy={busy} onClick={() => void test()}>Send me a test email</Button></div>}
      </div>
    </Card>
  );
}

/**
 * WhatsApp alerts to the owner (Meta's official Cloud API, charged per message by Meta): a new order, and a
 * shopper's UPI payment details. Off until the owner turns it on after adding the secrets to Supabase.
 */
function WhatsAppCard() {
  const api = useApi();
  const toast = useToast();
  const { user } = useSession();
  const st = useLoad(() => api.waStatus(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const owner = user?.role === 'owner';
  async function run(what: string, fn: () => Promise<void>, ok: string) {
    setBusy(what);
    try {
      await fn();
      toast('ok', ok);
      st.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  const s = st.data;
  return (
    <Card className="mb-5" title="WhatsApp alerts to you" actions={s && <Badge tone={s.enabled ? 'ok' : 'neutral'}>{s.enabled ? 'On' : 'Off'}</Badge>}>
      <div className="grid gap-3 text-[13.5px]" data-testid="wa-card">
        <p className="text-a-muted">
          A WhatsApp message to your number when a new order is placed and when a customer sends UPI payment details. Sent with Meta's official
          WhatsApp Cloud API: Meta charges for each message (about ₹0.12 plus GST in India; check your Meta billing for the current rate).
        </p>
        {s && (s.queued > 0 || s.failed > 0) && <p>{s.queued} waiting{s.failed ? ` · ${s.failed} could not be sent` : ''}{s.last_error ? ` · Last error: ${s.last_error}` : ''}</p>}
        {owner && (
          <div className="flex flex-wrap gap-2">
            {s?.enabled
              ? <>
                  <Button tone="primary" busy={busy === 'test'} onClick={() => void run('test', () => api.waTest(), 'Test message sent. It should reach your WhatsApp within a minute.')}>Send me a test message</Button>
                  <Button busy={busy === 'off'} onClick={() => void run('off', () => api.waSetEnabled(false), 'WhatsApp alerts are off.')}>Turn off</Button>
                </>
              : <Button tone="primary" busy={busy === 'on'} onClick={() => void run('on', () => api.waSetEnabled(true), 'WhatsApp alerts are on. Send a test message to check.')}>Turn on</Button>}
          </div>
        )}
        {owner && (
          <details className="rounded-xl border border-a-border p-3">
            <summary className="cursor-pointer font-medium">How to set it up (once)</summary>
            <ol className="mt-2 grid list-decimal gap-1.5 pl-5 text-a-muted">
              <li>At developers.facebook.com create an app (type Business) and add the WhatsApp product.</li>
              <li>In WhatsApp → API Setup, add a phone number for the shop to send from (a number not used in the WhatsApp app). Note its Phone number ID.</li>
              <li>In Meta Business Settings → System users, create an admin system user and generate a permanent token with the whatsapp_business_messaging permission. Add a payment method to the WhatsApp account.</li>
              <li>In WhatsApp Manager → Message templates, create a template named <b>order_alert</b>, category <b>Utility</b>, language <b>English</b>, with this body, and wait for approval:
                <pre className="mt-1 whitespace-pre-wrap rounded-lg bg-a-raised p-2 text-[12px] text-a-text">{'Rajalya Jewel order alert: {{1}}.\nOrder number: {{2}}\nCustomer: {{3}}\nAmount: {{4}}\nPlease check it in your admin.'}</pre>
              </li>
              <li>In Supabase → Edge Functions → Secrets add WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, and WHATSAPP_TO (your WhatsApp number with 91, digits only). Never paste these anywhere else.</li>
              <li>Come back here, press Turn on, then Send me a test message.</li>
            </ol>
          </details>
        )}
      </div>
    </Card>
  );
}

export default function Messages() {
  const api = useApi();
  const [status, setStatus] = useState<'queued' | 'all'>('queued');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const list = useLoad(() => api.listMessages({ status, page, pageSize: PAGE }), [status, page]);
  const settings = useLoad(() => api.getCheckoutSettings(), []);
  return (
    <>
      <PageHeader title="Customer messages" sub="Order updates waiting to be sent from your own email or WhatsApp. Times are in IST." />
      <WhatsAppCard />
      <EmailCard />
      <div className="mb-4 max-w-[240px]">
        <Select label="Show" value={status} onChange={(e) => { setStatus(e.target.value as 'queued' | 'all'); setPage(1); }}>
          <option value="queued">Waiting to be sent</option>
          <option value="all">All messages</option>
        </Select>
      </div>
      {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data ? <TableSkeleton /> : !list.data.rows.length ? (
        <Empty title={status === 'queued' ? 'Nothing waiting' : 'No messages yet'}>Messages appear here when orders are placed, paid, shipped, delivered or cancelled.</Empty>
      ) : (
        <>
          <ul className="grid gap-3" data-testid="messages-list">
            {list.data.rows.map((m: MessageRow) => (
              <li key={m.id} className="a-card p-4 text-[13.5px]">
                <p className="flex flex-wrap items-center gap-2">
                  <b className="font-medium">{NOTIFICATION_LABEL[m.kind]}</b> · {m.order_number}
                  <Badge tone={m.status === 'queued' ? 'warn' : m.status === 'sent' ? 'ok' : 'neutral'}>{m.status === 'queued' ? 'To send' : m.status === 'sent' ? 'Sent' : 'Skipped'}</Badge>
                  <span className="text-[12px] text-a-muted">{istDateTime(m.created_at)}</span>
                </p>
                <p className="text-a-muted">{m.to_email} · {m.to_phone}</p>
                {m.status === 'queued' && (open === m.id
                  ? <Composer row={m} siteUrl={settings.data?.site_url ?? null} onDone={() => { setOpen(null); list.reload(); }} />
                  : <Button tone="ghost" className="mt-1 -ml-3" onClick={() => setOpen(m.id)}>Write message</Button>)}
              </li>
            ))}
          </ul>
          <Pagination page={page} pageSize={PAGE} total={list.data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}

function Composer({ row, siteUrl, onDone }: { row: MessageRow; siteUrl: string | null; onDone: () => void }) {
  const api = useApi();
  const order = useLoad(() => api.getAdminOrder(row.order_id), [row.order_id]);
  if (order.error) return <ErrorNote message={order.error} onRetry={order.reload} />;
  if (!order.data) return <TableSkeleton rows={1} />;
  return <div className="mt-2"><MessageActions n={row} order={order.data} siteUrl={siteUrl} onDone={onDone} /></div>;
}
