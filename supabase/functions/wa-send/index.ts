// Supabase Edge Function: sends queued WhatsApp alerts to the owner through Meta's official WhatsApp Cloud API.
// Woken by the database (no payload); anyone calling it only makes it send what is already queued.
// Each delivered message is charged by Meta (utility template). The owner approved this.
// Secrets (Supabase dashboard → Edge Functions → Secrets; never in the website or Git):
//   WHATSAPP_TOKEN            a permanent System User access token with whatsapp_business_messaging
//   WHATSAPP_PHONE_NUMBER_ID  the Cloud API phone number ID that sends (WhatsApp Manager → API Setup)
//   WHATSAPP_TO               the owner's WhatsApp number with country code, digits only (e.g. 919876543210)
// Optional: WHATSAPP_TEMPLATE (default order_alert), WHATSAPP_LANG (default en), WHATSAPP_API_VERSION (default v26.0).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { processWa, templateBody } from './core.ts';
import type { WaOrder, WaRow } from './core.ts';

Deno.serve(async () => {
  const token = Deno.env.get('WHATSAPP_TOKEN'), phoneId = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID'), to = (Deno.env.get('WHATSAPP_TO') ?? '').replace(/\D/g, '');
  // not set up: leave the queue alone (nothing is claimed, so nothing is lost)
  if (!token || !phoneId || !/^\d{10,15}$/.test(to)) return Response.json({ sent: 0, note: 'not configured' });
  const template = Deno.env.get('WHATSAPP_TEMPLATE') || 'order_alert';
  const lang = Deno.env.get('WHATSAPP_LANG') || 'en';
  const version = Deno.env.get('WHATSAPP_API_VERSION') || 'v26.0';
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const result = await processWa({
    async pending() {
      const { data } = await db.rpc('wa_claim', { p_limit: 50 });
      return (data ?? []) as WaRow[];
    },
    async order(id) {
      const { data } = await db.from('orders').select('order_number, contact_name, total_minor, payment_method, payment_reference').eq('id', id).maybeSingle();
      return (data ?? null) as WaOrder | null;
    },
    async send(params) {
      const res = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(templateBody(to, template, lang, params)),
      });
      if (!res.ok) {
        const e = (await res.json().catch(() => null)) as { error?: { message?: string; code?: number } } | null;
        throw new Error(`WhatsApp ${res.status}${e?.error?.code ? ` (${e.error.code})` : ''}: ${e?.error?.message ?? 'request refused'}`);
      }
    },
    async done(ids) { await db.from('whatsapp_outbox').delete().in('id', ids); },
    async failed(ids, error) { await db.rpc('wa_failed', { p_ids: ids, p_error: error }); },
  });
  return Response.json(result);
});
