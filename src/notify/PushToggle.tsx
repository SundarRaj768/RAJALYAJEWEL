import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { pushConfigured, pushIsOn, pushSupported, pushTurnOff, pushTurnOn } from './push';
import { isAppleMobile, isStandalone } from '../pwa/app';
import { InstallApp } from '../pwa/InstallApp';

/** "Get updates on this device": order updates (with an order link) or staff new-order alerts. Opt-in only. */
export function PushToggle({ orderToken, label, className = '' }: { orderToken?: string; label: string; className?: string }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (pushSupported()) void pushIsOn(orderToken).then(setOn); }, [orderToken]);
  // iPhone and iPad allow notifications only for apps added to the Home Screen
  if (!pushSupported()) {
    if (!pushConfigured() || !isAppleMobile() || isStandalone()) return null;
    return (
      <div className={className} data-testid="push-install-hint">
        <p className="mb-2 text-[12.5px] text-a-muted">On iPhone and iPad, notifications work once this website is added to your Home Screen.</p>
        <InstallApp tone="light" />
      </div>
    );
  }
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
