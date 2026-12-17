// Sends what the database queued. Several updates to one order waiting together become one email.
// Sent rows are deleted (nothing is kept); a failed row is retried up to 5 times, then left for the admin to see.
import { orderPlaced, orderUpdate, staffNewOrder, testEmail } from './templates.ts';
import type { EmailEvent, EmailOrder, EmailShipment, Mail, Store } from './templates.ts';

export interface QueueRow { id: number; kind: 'order_placed' | 'order_update' | 'staff_new_order' | 'test'; order_id: string | null; event_id: string | null; to_email: string; attempts: number }

export interface Deps {
  pending(): Promise<QueueRow[]>;
  order(id: string): Promise<EmailOrder | null>;
  events(ids: string[]): Promise<EmailEvent[]>;
  shipment(orderId: string): Promise<EmailShipment | null>;
  done(ids: number[]): Promise<void>;
  failed(ids: number[], error: string): Promise<void>;
  send(to: string, mail: Mail): Promise<void>;
  store: Store;
}

export async function processQueue(d: Deps): Promise<{ sent: number; failed: number }> {
  const rows = await d.pending();
  // group: one email per (kind, order, recipient); updates are merged
  const groups = new Map<string, QueueRow[]>();
  for (const r of rows) {
    const key = r.kind === 'test' ? `test:${r.id}` : `${r.kind}:${r.order_id}:${r.to_email}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  let sent = 0, failed = 0;
  for (const g of groups.values()) {
    const r = g[0];
    const ids = g.map((x) => x.id);
    try {
      let mail: Mail | null = null;
      if (r.kind === 'test') mail = testEmail(d.store);
      else {
        const o = await d.order(r.order_id!);
        if (!o) { await d.done(ids); continue; } // order gone: nothing to say
        if (r.kind === 'order_placed') mail = orderPlaced(d.store, o);
        else if (r.kind === 'staff_new_order') mail = staffNewOrder(d.store, o);
        else {
          const ev = await d.events(g.map((x) => x.event_id).filter((x): x is string => !!x));
          if (!ev.length) { await d.done(ids); continue; }
          mail = orderUpdate(d.store, o, ev, await d.shipment(r.order_id!));
        }
      }
      await d.send(r.to_email, mail);
      await d.done(ids);
      sent++;
    } catch (e) {
      failed++;
      await d.failed(ids, String((e as Error)?.message ?? e).replace(/\s+/g, ' ').slice(0, 300));
    }
  }
  return { sent, failed };
}
