// What a WhatsApp alert to the owner says, and the queue logic (no Deno or network here, so it is tested in Node).
// The message is sent with a template the owner had approved by Meta (category Utility), body:
//   Rajalya Jewel order alert: {{1}}.
//   Order number: {{2}}
//   Customer: {{3}}
//   Amount: {{4}}
//   Please check it in your admin.

export interface WaRow { id: number; kind: 'new_order' | 'payment_sent' | 'test'; order_id: string | null; attempts: number }
export interface WaOrder { order_number: string; contact_name: string; total_minor: number; payment_method: string | null; payment_reference: string | null }

const rupees = (minor: number) => `₹${(minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
// template values: no new lines or tabs, no runs of spaces, at most 120 characters (Meta's rules for parameters)
export const clean = (s: string) => s.replace(/[\n\r\t]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, 120) || '-';

const METHOD: Record<string, string> = { upi_manual: 'UPI', cod: 'cash on delivery' };

/** The four template values for one alert. */
export function alertParams(kind: WaRow['kind'], o: WaOrder | null): [string, string, string, string] {
  if (kind === 'test' || !o) return ['this is a test message, WhatsApp alerts are working', 'TEST', '-', '-'];
  if (kind === 'payment_sent') {
    return [clean(`the customer sent UPI payment details${o.payment_reference ? ` (UTR ${o.payment_reference})` : ''}, please check your account`), clean(o.order_number), clean(o.contact_name), rupees(o.total_minor)];
  }
  const how = o.payment_method ? METHOD[o.payment_method] ?? o.payment_method : '';
  return [clean(`a new order was placed${how ? `, paying by ${how}` : ''}`), clean(o.order_number), clean(o.contact_name), rupees(o.total_minor)];
}

/** The Cloud API request body for one alert. */
export function templateBody(to: string, template: string, lang: string, params: string[]) {
  return {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: { name: template, language: { code: lang }, components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] },
  };
}

export interface WaDeps {
  pending(): Promise<WaRow[]>;
  order(id: string): Promise<WaOrder | null>;
  send(params: [string, string, string, string]): Promise<void>;
  done(ids: number[]): Promise<void>;
  failed(ids: number[], error: string): Promise<void>;
}

/** Sends what was queued: one message per row (an order gone since is dropped); a failure is retried up to 5 times. */
export async function processWa(d: WaDeps): Promise<{ sent: number; failed: number }> {
  let sent = 0, failed = 0;
  for (const r of await d.pending()) {
    try {
      const o = r.order_id ? await d.order(r.order_id) : null;
      if (r.kind !== 'test' && !o) { await d.done([r.id]); continue; }
      await d.send(alertParams(r.kind, o));
      await d.done([r.id]);
      sent++;
    } catch (e) {
      failed++;
      await d.failed([r.id], String((e as Error)?.message ?? e).replace(/\s+/g, ' ').slice(0, 300));
    }
  }
  return { sent, failed };
}
