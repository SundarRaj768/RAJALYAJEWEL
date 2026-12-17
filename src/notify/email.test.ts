/**
 * Order emails: templates (escaped, honest, from the order only) and the sender loop, sending through a real
 * SMTP conversation to a local test server over implicit TLS (port 465 style), as the Edge Function does with Gmail.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SMTPServer } from 'smtp-server';
import nodemailer from 'nodemailer';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { esc, eventLine, orderPlaced, orderUpdate, rupees, staffNewOrder, testEmail } from '../../supabase/functions/email-send/templates.ts';
import type { EmailOrder } from '../../supabase/functions/email-send/templates.ts';
import { processQueue } from '../../supabase/functions/email-send/core.ts';
import type { QueueRow } from '../../supabase/functions/email-send/core.ts';

const store = { name: 'Rajalya Jewel', site: 'https://shop.example' };
const order: EmailOrder = {
  order_number: 'RJ-2026-0007', public_token: 'a'.repeat(48), contact_name: 'Asha <b>Krishnan</b>', status: 'pending_payment',
  payment_status: 'unpaid', payment_method: 'upi_manual', subtotal_minor: 4_850_000, shipping_minor: 0, discount_minor: 50_000,
  total_minor: 4_800_000, placed_at: '2026-12-17T10:30:00Z',
  items: [{ name: 'Kamala Jhumka & "Pearl" drops', quantity: 1, line_total_minor: 4_850_000 }],
};

describe('email templates', () => {
  it('formats money the Indian way and escapes everything', () => {
    expect(rupees(4_850_000)).toBe('₹48,500');
    expect(rupees(12_345)).toBe('₹123.45');
    expect(esc('<script>"x"&\'y\'')).toBe('&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;');
  });
  it('order confirmation: items, totals, the order link, IST time and what happens next', () => {
    const m = orderPlaced(store, order);
    expect(m.subject).toBe('Order RJ-2026-0007 received · Rajalya Jewel');
    expect(m.html).toContain('Kamala Jhumka &amp; &quot;Pearl&quot; drops');
    expect(m.html).not.toContain('<b>Krishnan');
    expect(m.html).toContain('Hello Asha,');
    expect(m.html).toContain('−₹500');
    expect(m.html).toContain('₹48,000');
    expect(m.html).toContain(`https://shop.example/#/order/${'a'.repeat(48)}`);
    expect(m.html).toContain('IST');
    expect(m.text).toContain('Please complete the UPI payment');
    expect(m.html).not.toMatch(/within \d+ days|guarantee/i);
  });
  it('order update: every new step, the current status and tracking', () => {
    const m = orderUpdate(store, { ...order, status: 'shipped' }, [
      { at: '2026-12-18T10:00:00Z', kind: 'status', to_status: 'packed', note: '' },
      { at: '2026-12-18T12:00:00Z', kind: 'shipping', to_status: null, note: 'Shipped with Test Courier' },
    ], { courier_name: 'Test Courier', tracking_number: 'AB12345', tracking_url: 'https://track.example/AB12345' });
    expect(m.subject).toBe('Order RJ-2026-0007: Shipped · Rajalya Jewel');
    expect(m.html).toContain('<li style="margin:4px 0">Packed</li>');
    expect(m.html).toContain('Shipped with Test Courier');
    expect(m.html).toContain('AB12345');
    expect(m.html).toContain('href="https://track.example/AB12345"');
    expect(eventLine({ at: '', kind: 'status', to_status: 'cancelled', note: 'Out of stock' })).toBe('Cancelled: Out of stock');
  });
  it('owner alert and test email', () => {
    expect(staffNewOrder(store, order).subject).toBe('New order RJ-2026-0007 · ₹48,000');
    expect(staffNewOrder(store, order).html).toContain('https://shop.example/#/admin/orders');
    expect(testEmail(store).subject).toBe('Test email · Rajalya Jewel');
  });
});

// ---------------------------------------------------------------- the sender, over real SMTP + TLS
let server: SMTPServer;
const received: { to: string; raw: string; user: string }[] = [];
let port = 0;
beforeAll(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'smtp-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=localhost', '-days', '1', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'pipe' });
  server = new SMTPServer({
    secure: true, key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')),
    authMethods: ['PLAIN', 'LOGIN'],
    onAuth(auth, _s, cb) { auth.username === 'store@gmail.test' && auth.password === 'app-password-16ch' ? cb(null, { user: auth.username }) : cb(new Error('Invalid login')); },
    onData(stream, session, cb) {
      let raw = '';
      stream.on('data', (c) => { raw += c.toString(); });
      stream.on('end', () => {
        const to = session.envelope.rcptTo[0].address;
        if (to === 'bounce@example.com') return cb(new Error('Mailbox unavailable'));
        received.push({ to, raw, user: String(session.user) });
        cb();
      });
    },
  });
  await new Promise<void>((res) => server.listen(0, '127.0.0.1', () => res()));
  port = (server.server.address() as { port: number }).port;
});
afterAll(async () => { await new Promise<void>((res) => server.close(() => res())); });

describe('email sender', () => {
  it('sends one email per order and recipient (updates merged), deletes what was sent and retries failures', async () => {
    const mailer = nodemailer.createTransport({ host: '127.0.0.1', port, secure: true, auth: { user: 'store@gmail.test', pass: 'app-password-16ch' }, tls: { rejectUnauthorized: false } });
    let queue: (QueueRow & { last_error?: string })[] = [
      { id: 1, kind: 'order_placed', order_id: 'o1', event_id: null, to_email: 'asha@example.com', attempts: 0 },
      { id: 2, kind: 'staff_new_order', order_id: 'o1', event_id: null, to_email: 'owner@example.com', attempts: 0 },
      { id: 3, kind: 'order_update', order_id: 'o1', event_id: 'e1', to_email: 'asha@example.com', attempts: 0 },
      { id: 4, kind: 'order_update', order_id: 'o1', event_id: 'e2', to_email: 'asha@example.com', attempts: 0 },
      { id: 5, kind: 'order_placed', order_id: 'o1', event_id: null, to_email: 'bounce@example.com', attempts: 0 },
      { id: 6, kind: 'test', order_id: null, event_id: null, to_email: 'owner@example.com', attempts: 0 },
    ];
    const r = await processQueue({
      store,
      pending: async () => queue,
      order: async () => order,
      events: async (ids) => ids.map((id) => ({ at: '2026-12-18T10:00:00Z', kind: 'note', to_status: null, note: `Step ${id}` })),
      shipment: async () => null,
      done: async (ids) => { queue = queue.filter((q) => !ids.includes(q.id)); },
      failed: async (ids, error) => { queue = queue.map((q) => (ids.includes(q.id) ? { ...q, attempts: q.attempts + 1, last_error: error } : q)); },
      send: async (to, m) => { await mailer.sendMail({ from: { name: store.name, address: 'store@gmail.test' }, to, subject: m.subject, html: m.html, text: m.text }); },
    });
    expect(r).toEqual({ sent: 4, failed: 1 });
    expect(received.map((x) => x.to).sort()).toEqual(['asha@example.com', 'asha@example.com', 'owner@example.com', 'owner@example.com']);
    expect(received.every((x) => x.user === 'store@gmail.test')).toBe(true);
    const update = received.find((x) => /There is an update/.test(x.raw))!;
    expect(update.raw).toContain('Step e1');
    expect(update.raw).toContain('Step e2');
    expect(received[0].raw).toMatch(/From: "?Rajalya Jewel"? <store@gmail\.test>/);
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ id: 5, attempts: 1 });
    expect(queue[0].last_error).toMatch(/Mailbox unavailable/);
  });

  it('a wrong app password fails without losing the queue', async () => {
    const bad = nodemailer.createTransport({ host: '127.0.0.1', port, secure: true, auth: { user: 'store@gmail.test', pass: 'wrong' }, tls: { rejectUnauthorized: false } });
    let queue: QueueRow[] = [{ id: 9, kind: 'test', order_id: null, event_id: null, to_email: 'owner@example.com', attempts: 0 }];
    const r = await processQueue({
      store, pending: async () => queue, order: async () => null, events: async () => [], shipment: async () => null,
      done: async (ids) => { queue = queue.filter((q) => !ids.includes(q.id)); },
      failed: async (ids) => { queue = queue.map((q) => (ids.includes(q.id) ? { ...q, attempts: q.attempts + 1 } : q)); },
      send: async (to, m) => { await bad.sendMail({ from: 'store@gmail.test', to, subject: m.subject, text: m.text }); },
    });
    expect(r).toEqual({ sent: 0, failed: 1 });
    expect(queue).toEqual([{ id: 9, kind: 'test', order_id: null, event_id: null, to_email: 'owner@example.com', attempts: 1 }]);
  });
});
