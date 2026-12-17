import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { pushIsOn, pushSupported, pushTurnOff, pushTurnOn } from './push';

/** "Get updates on this device": order updates (with an order link) or staff new-order alerts. Opt-in only. */
export function PushToggle({ orderToken, label, className = '' }: { orderToken?: string; label: string; className?: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (pushSupported()) void pushIsOn(orderToken).then(setOn); }, [orderToken]);
  if (!pushSupported()) return null;
  async function toggle() {
    setBusy(true);
    setMsg(null);
    try {
      if (on) { await pushTurnOff(orderToken); setOn(false); }
      else { await pushTurnOn(orderToken); setOn(true); }
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={className} data-testid="push-toggle">
      <button type="button" onClick={toggle} disabled={busy || on === null} aria-pressed={!!on}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-a-border px-4 text-[13px] hover:border-a-accent disabled:opacity-60">
        {on ? <BellOff size={16} aria-hidden="true" /> : <Bell size={16} aria-hidden="true" />}
        {on ? `${label}: on (tap to turn off)` : label}
      </button>
      {msg && <p className="mt-1 text-[12.5px] text-a-danger" role="alert">{msg}</p>}
    </div>
  );
}
