/** Phase 4.7d: returns. Off until the owner sets them up; refunds are recorded by hand, never automatic. */
export interface ReturnSettings { returns_enabled: boolean; window_days: number | null; policy_text: string }
export const DEFAULT_RETURN_SETTINGS: ReturnSettings = { returns_enabled: false, window_days: null, policy_text: '' };

export type ReturnReason = 'damaged' | 'wrong_item' | 'not_as_described' | 'size_fit' | 'changed_mind' | 'other';
export const RETURN_REASONS: Record<ReturnReason, string> = {
  damaged: 'Arrived damaged',
  wrong_item: 'Wrong piece sent',
  not_as_described: 'Not as shown on the website',
  size_fit: 'Size or fit',
  changed_mind: 'Changed my mind',
  other: 'Something else',
};
export type ReturnStatus = 'requested' | 'approved' | 'rejected' | 'received' | 'refunded' | 'closed';
export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
  requested: 'Requested', approved: 'Approved – please send it back', rejected: 'Declined', received: 'Received by the shop', refunded: 'Refunded', closed: 'Closed',
};
export interface ReturnItem { item_id: string; name: string; quantity: number }
export interface ReturnRequestView { status: ReturnStatus; items: ReturnItem[]; reason: ReturnReason; details: string; staff_note: string; refund_minor: number | null; created_at: string; refunded_at: string | null }
export interface ReturnInfo {
  availability: 'available' | 'off' | 'not_delivered' | 'window_closed' | 'requested';
  window_days: number | null;
  policy_text: string;
  deadline: string | null;
  items: { id: string; name: string; sku: string; quantity: number }[];
  request: ReturnRequestView | null;
}
export interface ReturnRequestInput { items: { item_id: string; quantity: number }[]; reason: ReturnReason; details: string; /** one-time bot-check pass (live site only) */ human?: string | null }
export interface AdminReturn {
  id: string; order_number: string; order_id: string; customer: string; status: ReturnStatus; items: ReturnItem[]; reason: ReturnReason; details: string;
  staff_note: string; refund_minor: number | null; refund_reference: string | null; refundable_minor: number; payment_status: string; created_at: string;
}

export function validateReturnSettings(s: ReturnSettings): Record<string, string> {
  const e: Record<string, string> = {};
  if (s.window_days != null && (!Number.isInteger(s.window_days) || s.window_days < 1 || s.window_days > 60)) e.window_days = 'Choose 1 to 60 days';
  if (s.returns_enabled && s.window_days == null) e.window_days = 'Set how many days customers have to ask for a return';
  if (s.policy_text.length > 1000 || /[<>]/.test(s.policy_text)) e.policy_text = 'Keep it under 1000 characters, without < or >';
  return e;
}

export function validateReturnRequest(r: ReturnRequestInput, bought: { id: string; quantity: number }[]): Record<string, string> {
  const e: Record<string, string> = {};
  const ok = r.items.length > 0 && r.items.every((i) => { const b = bought.find((x) => x.id === i.item_id); return !!b && Number.isInteger(i.quantity) && i.quantity >= 1 && i.quantity <= b.quantity; });
  if (!ok) e.items = 'Choose the pieces to return';
  if (!(r.reason in RETURN_REASONS)) e.reason = 'Choose a reason';
  if (r.details.length > 500 || /[<>]/.test(r.details)) e.details = 'Keep it under 500 characters, without < or >';
  else if (r.reason === 'other' && r.details.trim().length < 5) e.details = 'Tell us a little about the reason';
  return e;
}

/** Most that can be refunded for the pieces coming back: what was paid for them (delivery not included). */
export function refundable(items: ReturnItem[], lines: { id: string; quantity: number; line_total_minor: number; discount_minor: number }[]): number {
  return items.reduce((s, i) => {
    const l = lines.find((x) => x.id === i.item_id);
    return l ? s + Math.floor(((l.line_total_minor - l.discount_minor) * i.quantity) / l.quantity) : s;
  }, 0);
}

export const REFUND_REF_RE = /^[A-Za-z0-9-]{4,40}$/;
