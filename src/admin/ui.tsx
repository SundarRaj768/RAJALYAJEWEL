import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { asset } from '../utils/format';

// ------------------------------------------------------------------ buttons
type Tone = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({ tone = 'secondary', busy = false, icon, children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; busy?: boolean; icon?: ReactNode }) {
  const tones: Record<Tone, string> = {
    primary: 'a-btn a-btn-primary',
    secondary: 'a-btn a-btn-secondary border border-a-border bg-a-surface text-a-text',
    ghost: 'a-btn text-a-muted hover:bg-a-accent-soft hover:text-a-text',
    danger: 'a-btn border border-a-danger/40 text-a-danger hover:bg-a-danger/10',
  };
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 text-[13.5px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${tones[tone]} ${className}`}
    >
      {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ form fields
export function Field({ label, hint, error, children, id }: { label: string; hint?: string; error?: string; children: (id: string, describedBy?: string) => ReactNode; id?: string }) {
  const auto = useId();
  const fid = id ?? auto;
  const desc = error ? `${fid}-err` : hint ? `${fid}-hint` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fid} className="text-[12.5px] font-medium text-a-muted">{label}</label>
      {children(fid, desc)}
      {error ? <p id={`${fid}-err`} className="text-[12px] text-a-danger" role="alert">{error}</p> : hint ? <p id={`${fid}-hint`} className="text-[12px] text-a-muted">{hint}</p> : null}
    </div>
  );
}
export function TextInput({ label, hint, error, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  return <Field label={label} hint={hint} error={error}>{(id, d) => <input id={id} aria-describedby={d} aria-invalid={!!error} className="a-input" {...rest} />}</Field>;
}
export function TextArea({ label, hint, error, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; error?: string }) {
  return <Field label={label} hint={hint} error={error}>{(id, d) => <textarea id={id} aria-describedby={d} aria-invalid={!!error} className="a-input min-h-24 resize-y" {...rest} />}</Field>;
}
export function Select({ label, hint, error, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: string; error?: string }) {
  return <Field label={label} hint={hint} error={error}>{(id, d) => <select id={id} aria-describedby={d} aria-invalid={!!error} className="a-input" {...rest}>{children}</select>}</Field>;
}
export function Toggle({ label, checked, onChange, disabled, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${checked ? '' : 'bg-a-border'}`}
        style={checked ? { background: 'var(--j-grad)', boxShadow: '0 6px 14px -8px var(--j-ruby)' } : undefined}
      >
        <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${checked ? 'translate-x-5' : ''}`} />
      </button>
      <label htmlFor={id} className="text-[13.5px]">
        {label}
        {hint && <span className="block text-[12px] text-a-muted">{hint}</span>}
      </label>
    </div>
  );
}

// ------------------------------------------------------------------ display
export function PageHeader({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-serif text-[34px] leading-tight md:text-[40px]"><span className="text-jewel">{title}</span></h1>
        {sub && <p className="mt-1 text-[13.5px] text-a-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'accent'; children: ReactNode }) {
  const t = {
    neutral: 'bg-a-raised text-a-muted border-a-border',
    ok: 'bg-a-ok/10 text-a-ok border-a-ok/25',
    warn: 'bg-a-warn/10 text-a-warn border-a-warn/25',
    danger: 'bg-a-danger/10 text-a-danger border-a-danger/25',
    accent: 'bg-a-accent-soft text-a-accent border-a-accent/25',
  }[tone];
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium ${t}`}>{children}</span>;
}
export const STATUS_TONE = { active: 'ok', draft: 'neutral', inactive: 'warn', archived: 'danger' } as const;
export const TXN_LABEL: Record<string, string> = { opening: 'Opening stock', received: 'Received', adjustment: 'Adjustment', damaged: 'Damaged', reserved: 'Reserved', released: 'Released', returned: 'Returned', sold: 'Sold (shipped)' };
export const STOCK_LABEL = { in_stock: 'In stock', low_stock: 'Low stock', out_of_stock: 'Out of stock', made_to_order: 'Made to order' } as const;
export const STOCK_TONE = { in_stock: 'ok', low_stock: 'warn', out_of_stock: 'danger', made_to_order: 'accent' } as const;

export function Card({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`a-card p-5 ${className}`}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="font-serif text-[22px] leading-tight">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`a-skeleton ${className}`} aria-hidden="true" />;
}
export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-12" />)}
    </div>
  );
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-a-border px-6 py-12 text-center">
      <p className="font-serif text-[20px]">{title}</p>
      {children && <p className="max-w-[44ch] text-[13.5px] text-a-muted">{children}</p>}
      {action}
    </div>
  );
}
export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-a-danger/30 bg-a-danger/5 px-4 py-3 text-[13.5px] text-a-danger" role="alert">
      <span className="flex items-center gap-2"><AlertTriangle size={16} aria-hidden="true" /> {message}</span>
      {onRetry && <Button tone="ghost" onClick={onRetry}>Try again</Button>}
    </div>
  );
}
export function Thumb({ src, alt = '' }: { src?: string; alt?: string }) {
  return src ? (
    <img src={asset(src)} alt={alt} loading="lazy" className="h-11 w-11 shrink-0 rounded-xl border border-a-border object-cover" />
  ) : (
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-dashed border-a-border text-[10px] text-a-muted">No photo</span>
  );
}
export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-2 pt-3 text-[13px] text-a-muted">
      <span>{total === 0 ? 'No results' : `${(page - 1) * pageSize + 1}–${Math.min(total, page * pageSize)} of ${total}`}</span>
      <span className="flex gap-1">
        <Button tone="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <Button tone="ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
      </span>
    </nav>
  );
}

// ------------------------------------------------------------------ dialogs
export function Modal({ open, title, onClose, children, footer, wide = false }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  // the latest onClose, without re-running the focus setup: pages pass a new function on every render, and
  // re-running it on each keystroke moved the focus away (on phones the keyboard closed after every digit)
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus(), 30);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/35 p-4 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className={`a-card flex max-h-[90svh] w-full flex-col ${wide ? 'max-w-[760px]' : 'max-w-[480px]'}`}
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 10, opacity: 0 }}
          >
            <div className="flex items-center justify-between border-b border-a-border px-5 py-3.5">
              <h2 className="font-serif text-[22px]">{title}</h2>
              <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-full text-a-muted hover:bg-a-accent-soft"><X size={18} /></button>
            </div>
            <div className="overflow-y-auto px-5 py-4">{children}</div>
            {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-a-border px-5 py-3.5">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface ConfirmState { title: string; body: string; confirm: string; danger?: boolean; resolve: (ok: boolean) => void }
const ConfirmCtx = createContext<(o: Omit<ConfirmState, 'resolve'>) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

interface Toast { id: number; tone: 'ok' | 'error'; text: string }
const ToastCtx = createContext<(tone: Toast['tone'], text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const ask = useCallback((o: Omit<ConfirmState, 'resolve'>) => new Promise<boolean>((resolve) => setConfirm({ ...o, resolve })), []);
  const toast = useCallback((tone: Toast['tone'], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, tone, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 6000 : 3500);
  }, []);
  const close = (ok: boolean) => {
    confirm?.resolve(ok);
    setConfirm(null);
  };
  return (
    <ConfirmCtx.Provider value={ask}>
      <ToastCtx.Provider value={toast}>
        {children}
        <Modal open={!!confirm} title={confirm?.title ?? ''} onClose={() => close(false)} footer={<><Button onClick={() => close(false)}>Cancel</Button><Button tone={confirm?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{confirm?.confirm}</Button></>}>
          <p className="text-[14px] text-a-muted">{confirm?.body}</p>
        </Modal>
        <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[min(380px,calc(100vw-32px))] flex-col gap-2" aria-live="polite">
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div key={t.id} initial={{ opacity: 0, y: 16, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }} transition={{ type: 'spring', stiffness: 380, damping: 26 }} style={{ borderLeft: `5px solid ${t.tone === 'ok' ? 'var(--j-emerald)' : 'var(--j-ruby)'}` }} className={`pointer-events-auto flex items-start gap-2 rounded-2xl border px-4 py-3 text-[13.5px] shadow-lg ${t.tone === 'ok' ? 'border-a-ok/30 bg-a-surface text-a-text' : 'border-a-danger/40 bg-a-surface text-a-danger'}`} role={t.tone === 'error' ? 'alert' : 'status'} data-testid="toast">
                {t.tone === 'ok' ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-a-ok" aria-hidden="true" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}
                {t.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </ToastCtx.Provider>
    </ConfirmCtx.Provider>
  );
}

// ------------------------------------------------------------------ data loading
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn().then(
      (data) => alive && setState({ data, error: null, loading: false }),
      (e: Error) => alive && setState({ data: null, error: e.message || 'Could not load', loading: false }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}

export const rupees = (minor: number | null | undefined) =>
  minor == null ? '—' : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: minor % 100 ? 2 : 0 }).format(minor / 100);
export const when = (iso: string) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
