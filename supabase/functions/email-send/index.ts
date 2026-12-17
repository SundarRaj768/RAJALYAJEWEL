// Supabase Edge Function: sends queued order emails through the store's SMTP mailbox (free Gmail SMTP).
// Woken by the database (no payload); anyone calling it only makes it send what is already queued.
// Secrets (Supabase dashboard → Edge Functions → Secrets; never in the website or Git):
//   SMTP_USER  the Gmail address that sends (e.g. rajalyajewel@gmail.com)
//   SMTP_PASS  its 16-character Google app password
// Optional: SMTP_HOST (default smtp.gmail.com), SMTP_PORT (default 465, implicit TLS; Edge Functions block 25 and 587),
//           SITE_URL (default the live website). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';
import { processQueue } from './core.ts';
import type { QueueRow } from './core.ts';
import type { EmailEvent, EmailOrder, EmailShipment } from './templates.ts';

const SITE = (Deno.env.get('SITE_URL') ?? 'https://rajalyajewel.sundarraj768.workers.dev').replace(/\/+$/, '');

Deno.serve(async () => {
  const user = Deno.env.get('SMTP_USER'), pass = Deno.env.get('SMTP_PASS');
  if (!user || !pass) return Response.json({ sent: 0, note: 'not configured' });
  const port = Number(Deno.env.get('SMTP_PORT') ?? 465);
  const mailer = nodemailer.createTransport({ host: Deno.env.get('SMTP_HOST') ?? 'smtp.gmail.com', port, secure: port === 465, auth: { user, pass } });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const brand = (await db.from('brand_settings').select('business_name').eq('id', 1).maybeSingle()).data as { business_name: string } | null;
  const store = { name: brand?.business_name || 'Rajalya Jewel', site: SITE };

  const result = await processQueue({
    store,
    async pending() {
      // claimed atomically, so two wake-ups never send the same email twice
      const { data } = await db.rpc('email_claim', { p_limit: 50 });
      return (data ?? []) as QueueRow[];
    },
    async order(id) {
      const { data } = await db.from('orders')
        .select('order_number, public_token, contact_name, status, payment_status, payment_method, subtotal_minor, shipping_minor, discount_minor, total_minor, placed_at, order_items(name, quantity, line_total_minor)')
        .eq('id', id).maybeSingle();
      if (!data) return null;
      const { order_items, ...o } = data as Record<string, unknown> & { order_items: EmailOrder['items'] };
      return { ...(o as unknown as Omit<EmailOrder, 'items'>), items: order_items ?? [] };
    },
    async events(ids) {
      const { data } = await db.from('order_events').select('at, kind, to_status, note').in('id', ids).eq('visible_to_customer', true).order('at');
      return (data ?? []) as EmailEvent[];
    },
    async shipment(orderId) {
      const { data } = await db.from('shipments').select('courier_name, tracking_number, tracking_url').eq('order_id', orderId).maybeSingle();
      return (data ?? null) as EmailShipment | null;
    },
    async done(ids) { await db.from('email_outbox').delete().in('id', ids); },
    async failed(ids, error) { await db.rpc('email_failed', { p_ids: ids, p_error: error }); },
    async send(to, mail) {
      await mailer.sendMail({ from: { name: store.name, address: user }, to, subject: mail.subject, html: mail.html, text: mail.text });
    },
  });
  return Response.json(result);
});
