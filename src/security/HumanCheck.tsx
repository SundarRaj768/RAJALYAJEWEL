import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

/**
 * Cloudflare Turnstile bot protection (free). Shown only where something is submitted (order, return, review),
 * and only on the live site (VITE_TURNSTILE_SITE_KEY). Usually invisible; a checkbox appears only when Cloudflare
 * is unsure. The token is exchanged at /api/human for a one-time pass the database checks.
 */
export const TURNSTILE_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || '';
export type HumanPurpose = 'order' | 'return' | 'review';
export interface HumanCheckHandle { pass: () => Promise<string | null> }

type TS = {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  getResponse: (id: string) => string | undefined;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: TS } }

let script: Promise<TS> | null = null;
function loadTurnstile(): Promise<TS> {
  script ??= new Promise((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('Bot protection did not load')));
    s.onerror = () => { script = null; reject(new Error('Bot protection did not load. Check your connection and try again.')); };
    document.head.appendChild(s);
  });
  return script;
}

export const HumanCheck = forwardRef<HumanCheckHandle, { purpose: HumanPurpose; className?: string }>(function HumanCheck({ purpose, className }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  const waiters = useRef<((t: string | null) => void)[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !box.current) return;
    let alive = true;
    loadTurnstile().then((ts) => {
      if (!alive || !box.current) return;
      id.current = ts.render(box.current, {
        sitekey: TURNSTILE_SITE_KEY, action: purpose, appearance: 'interaction-only', theme: 'light',
        callback: (t: string) => { setProblem(null); waiters.current.splice(0).forEach((w) => w(t)); },
        'error-callback': () => { setProblem('Bot check could not run. Please try again.'); waiters.current.splice(0).forEach((w) => w(null)); },
        'expired-callback': () => { if (id.current) ts.reset(id.current); },
      });
    }).catch((e: Error) => setProblem(e.message));
    return () => { alive = false; if (id.current) window.turnstile?.remove(id.current); id.current = null; };
  }, [purpose]);

  useImperativeHandle(ref, () => ({
    async pass() {
      if (!TURNSTILE_SITE_KEY) return null;
      const ts = await loadTurnstile();
      const ready = id.current ? ts.getResponse(id.current) : undefined;
      const token = ready || (await new Promise<string | null>((r) => { waiters.current.push(r); setTimeout(() => r(null), 30_000); }));
      if (!token) throw new Error('Please confirm you are not a robot (tick the box) and try again.');
      try {
        const res = await fetch('/api/human', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, purpose }) });
        // not set up on the server yet: carry on without a pass (the database decides whether one is needed)
        if (res.status === 503 || res.status === 404) return null;
        const body = (await res.json().catch(() => ({}))) as { pass?: string; error?: string };
        if (!res.ok || !body.pass) throw new Error(body.error ?? 'Please confirm you are not a robot and try again.');
        return body.pass;
      } finally {
        if (id.current) ts.reset(id.current); // each token works once
      }
    },
  }), [purpose]);

  if (!TURNSTILE_SITE_KEY) return null;
  return (
    <div className={className}>
      <div ref={box} data-testid={`human-${purpose}`} />
      {problem && <p className="mt-1 text-[12.5px] text-red-700" role="alert">{problem}</p>}
    </div>
  );
});
