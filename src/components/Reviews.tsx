import { useEffect, useState } from 'react';
import { HumanCheck } from '../security/HumanCheck';
import type { HumanCheckHandle } from '../security/HumanCheck';
import { AnimatePresence, animate, motion, useInView, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { useRef } from 'react';
import { Check, Star } from 'lucide-react';
import { getBackend } from '../api';
import type { ReviewState, ReviewSummary } from '../domain/reviews';
import { validateReview } from '../domain/reviews';

const WORDS = ['', 'Not for me', 'It’s okay', 'Good', 'Lovely', 'Absolutely love it'];
const dateText = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** Reviews from verified buyers. Only approved reviews are shown; nothing is shown when there are none. */
export function Reviews({ productId }: { productId: string }) {
  const [summary, setSummary] = useState<ReviewSummary | null>(null);
  const [state, setState] = useState<ReviewState | null>(null);
  const reload = () => {
    void getBackend().then(async (b) => {
      const [s, st] = await Promise.all([b.getReviews(productId), b.getReviewState(productId).catch(() => ({ state: 'sign_in' }) as ReviewState)]);
      setSummary(s);
      setState(st);
    }).catch(() => setSummary({ average: 0, count: 0, histogram: [0, 0, 0, 0, 0], reviews: [] }));
  };
  useEffect(reload, [productId]);

  return (
    <section className="mt-14" aria-labelledby="reviews-title" data-testid="reviews">
      <h2 id="reviews-title" className="font-serif text-[30px]">Reviews</h2>
      {!summary ? <div className="mt-5 h-32 animate-pulse rounded-[20px] bg-soft" /> : (
        <div className="mt-5 grid gap-8 md:grid-cols-[280px_1fr]">
          <div>
            {summary.count > 0 ? <Summary s={summary} /> : (
              <div className="rounded-[20px] bg-soft p-5" data-testid="reviews-empty">
                <Stars value={0} size={20} />
                <p className="mt-3 font-serif text-[20px]">No reviews yet</p>
                <p className="mt-1 text-[13.5px] text-ink/70">Reviews come only from customers who bought this piece.</p>
              </div>
            )}
            {state && <Write productId={productId} state={state} onDone={reload} />}
          </div>
          <ReviewList s={summary} />
        </div>
      )}
    </section>
  );
}

function Summary({ s }: { s: ReviewSummary }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, margin: '-40px' });
  const reduced = useReducedMotion();
  const n = useMotionValue(reduced ? s.average : 0);
  const text = useTransform(n, (v) => v.toFixed(1));
  useEffect(() => {
    if (!seen || reduced) return;
    const c = animate(n, s.average, { duration: 1.1, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [seen, reduced, s.average, n]);
  const max = Math.max(...s.histogram, 1);
  return (
    <div ref={ref} className="rounded-[20px] bg-soft p-5" data-testid="reviews-summary">
      <div className="flex items-end gap-3">
        <span className="sr-only">Average rating {s.average.toFixed(1)} out of 5</span>
        <motion.span className="font-serif text-[52px] leading-none" aria-hidden="true" data-testid="reviews-average">{text}</motion.span>
        <div className="pb-1.5">
          <Stars value={seen || reduced ? s.average : 0} size={18} animated />
          <p className="mt-1 text-[12.5px] text-ink/70">{s.count} {s.count === 1 ? 'review' : 'reviews'} · verified buyers</p>
        </div>
      </div>
      <ul className="mt-4 grid gap-1.5" aria-label="Ratings breakdown">
        {[5, 4, 3, 2, 1].map((k, i) => (
          <li key={k} className="flex items-center gap-2 text-[12px] text-ink/70">
            <span className="w-3">{k}</span>
            <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10">
              <motion.span className="absolute inset-y-0 left-0 rounded-full bg-gold"
                initial={{ width: reduced ? `${(s.histogram[k - 1] / max) * 100}%` : 0 }}
                animate={seen ? { width: `${(s.histogram[k - 1] / max) * 100}%` } : undefined}
                transition={{ duration: 0.8, delay: 0.15 + i * 0.08, ease: [0.22, 1, 0.36, 1] }} />
            </span>
            <span className="w-5 text-right">{s.histogram[k - 1]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Stars that fill from the left; with `animated`, each one glows in turn. */
export function Stars({ value, size = 16, animated = false }: { value: number; size?: number; animated?: boolean }) {
  const reduced = useReducedMotion();
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${value} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
            <Star size={size} className="absolute inset-0 text-gold/35" strokeWidth={1.5} aria-hidden="true" />
            <motion.span className="absolute inset-y-0 left-0 overflow-hidden"
              initial={{ width: animated && !reduced ? 0 : `${fill * 100}%` }} animate={{ width: `${fill * 100}%` }}
              transition={{ duration: 0.35, delay: animated && !reduced ? 0.25 + i * 0.12 : 0, ease: 'easeOut' }}>
              <Star size={size} className="text-gold" fill="currentColor" strokeWidth={1.5} aria-hidden="true" />
            </motion.span>
          </span>
        );
      })}
    </span>
  );
}

function ReviewList({ s }: { s: ReviewSummary }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(4);
  if (!s.count) return <div />;
  return (
    <div>
      <ul className="grid gap-3" data-testid="review-list">
        <AnimatePresence initial>
          {s.reviews.slice(0, shown).map((r, i) => (
            <motion.li key={r.id} className="rounded-[20px] border border-ink/10 bg-white/60 p-5"
              initial={reduced ? false : { opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-30px' }}
              transition={{ duration: 0.5, delay: (i % 4) * 0.08, ease: [0.22, 1, 0.36, 1] }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Stars value={r.rating} size={14} />
                <span className="text-[12px] text-ink/60">{dateText(r.created_at)}</span>
              </div>
              {r.title && <p className="mt-2 font-medium">{r.title}</p>}
              <p className="mt-1 whitespace-pre-line text-[14px] text-ink/85">{r.body}</p>
              <p className="mt-2 flex items-center gap-1 text-[12px] text-ink/60"><Check size={13} className="text-gold" aria-hidden="true" /> {r.author_name} · verified buyer</p>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {s.count > shown && <button type="button" onClick={() => setShown((n) => n + 6)} className="mt-3 min-h-11 rounded-full border border-ink/20 px-5 text-[13px] hover:border-gold">Show more reviews</button>}
    </div>
  );
}

function Write({ productId, state, onDone }: { productId: string; state: ReviewState; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const prev = 'review' in state ? state.review : null;
  const [rating, setRating] = useState(prev?.rating ?? 0);
  const [title, setTitle] = useState(prev?.title ?? '');
  const [body, setBody] = useState(prev?.body ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const humanRef = useRef<HumanCheckHandle>(null);
  const reduced = useReducedMotion();

  if (sent) {
    return (
      <motion.div className="mt-4 flex items-center gap-3 rounded-[20px] border border-gold/40 p-4 text-[13.5px]" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} data-testid="review-sent">
        <motion.span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold text-white" initial={reduced ? false : { scale: 0, rotate: -45 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 16 }}>
          <Check size={18} aria-hidden="true" />
        </motion.span>
        Thank you! Your review will appear once the shop has checked it.
      </motion.div>
    );
  }
  if (state.state === 'sign_in') return <p className="mt-4 text-[13px] text-ink/70">Bought this piece? <a href="#/account" className="text-gold-dark underline">Sign in</a> to review it.</p>;
  if (state.state === 'not_bought') return <p className="mt-4 text-[13px] text-ink/70">You can review this piece once your order with it is delivered.</p>;
  if (state.state === 'pending' && !open) return <p className="mt-4 text-[13px] text-ink/70" data-testid="review-pending">Your review is waiting for approval. <button type="button" className="text-gold-dark underline" onClick={() => setOpen(true)}>Edit</button></p>;
  if (state.state === 'published' && !open) return <p className="mt-4 text-[13px] text-ink/70">Thanks for your review. <button type="button" className="text-gold-dark underline" onClick={() => setOpen(true)}>Edit</button></p>;

  async function send() {
    const input = { rating, title, body };
    const e = validateReview(input);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const human = await humanRef.current?.pass() ?? null;
      await (await getBackend()).submitReview(productId, { ...input, human });
      setSent(true);
      onDone();
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      {state.state === 'rejected' && !open && (
        <p className="mb-2 text-[13px] text-ink/75">Your review wasn’t published{state.review.reject_reason ? `: ${state.review.reject_reason}` : ''}.</p>
      )}
      {!open ? (
        <motion.button type="button" onClick={() => setOpen(true)} whileTap={{ scale: 0.97 }}
          className="min-h-11 w-full rounded-full bg-ink px-5 text-[13.5px] font-medium text-white" data-testid="write-review">
          {state.state === 'rejected' ? 'Edit your review' : 'Write a review'}
        </motion.button>
      ) : (
        <motion.form className="grid gap-3 rounded-[20px] border border-ink/10 p-4" data-testid="review-form"
          initial={reduced ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} transition={{ duration: 0.35 }}
          onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <fieldset>
            <legend className="text-[13px] text-ink/70">Your rating</legend>
            <StarPicker value={rating} onChange={setRating} />
            <p className="h-5 text-[12.5px] text-gold-dark" aria-live="polite">{WORDS[rating]}</p>
            {errors.rating && <p className="text-[12.5px] text-red-700" role="alert">{errors.rating}</p>}
          </fieldset>
          <label className="grid gap-1 text-[13px]">Title (optional)
            <input className="min-h-11 rounded-xl border border-ink/20 bg-white px-3 text-[14px]" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
            {errors.title && <span className="text-[12.5px] text-red-700">{errors.title}</span>}
          </label>
          <label className="grid gap-1 text-[13px]">Your review
            <textarea className="min-h-28 rounded-xl border border-ink/20 bg-white p-3 text-[14px]" maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} />
            <span className="flex justify-between text-[12px] text-ink/60"><span className="text-red-700">{errors.body}</span><span>{body.trim().length}/1000</span></span>
          </label>
          {errors.form && <p className="text-[13px] text-red-700" role="alert">{errors.form}</p>}
          <HumanCheck ref={humanRef} purpose="review" />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="min-h-11 flex-1 rounded-full bg-ink px-5 text-[13.5px] font-medium text-white disabled:opacity-60">{busy ? 'Sending…' : 'Send review'}</button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-full border border-ink/20 px-5 text-[13.5px]">Cancel</button>
          </div>
          <p className="text-[11.5px] text-ink/60">Shown with your first name and initial after the shop approves it.</p>
        </motion.form>
      )}
    </div>
  );
}

/** Five tappable stars: they light up as you hover and pop with a little sparkle when chosen. */
function StarPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hover, setHover] = useState(0);
  const [burst, setBurst] = useState(0);
  const reduced = useReducedMotion();
  const shown = hover || value;
  return (
    <div className="mt-1 flex gap-1" role="radiogroup" aria-label="Rating" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((k) => (
        <motion.button key={k} type="button" role="radio" aria-checked={value === k} aria-label={`${k} star${k > 1 ? 's' : ''}`}
          className="relative grid h-11 w-11 place-items-center rounded-full" data-testid={`star-${k}`}
          onMouseEnter={() => setHover(k)} onFocus={() => setHover(k)} onBlur={() => setHover(0)}
          onClick={() => { onChange(k); setBurst((b) => b + 1); }}
          whileHover={reduced ? undefined : { scale: 1.12 }} whileTap={reduced ? undefined : { scale: 0.9 }}>
          <motion.span key={`${k}-${value >= k ? burst : 0}`} initial={reduced || value < k ? false : { scale: 0.4 }} animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 500, damping: 14, delay: (k - 1) * 0.04 }}>
            <Star size={28} strokeWidth={1.5} className={k <= shown ? 'text-gold' : 'text-ink/25'} fill={k <= shown ? 'currentColor' : 'none'} />
          </motion.span>
          {!reduced && value === k && burst > 0 && (
            <span key={burst} className="pointer-events-none absolute inset-0" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map((j) => (
                <motion.span key={j} className="absolute top-1/2 left-1/2 h-1.5 w-1.5 rounded-full bg-gold"
                  initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                  animate={{ x: Math.cos((j / 6) * Math.PI * 2) * 22, y: Math.sin((j / 6) * Math.PI * 2) * 22, opacity: 0, scale: 0.3 }}
                  transition={{ duration: 0.55, ease: 'easeOut' }} />
              ))}
            </span>
          )}
        </motion.button>
      ))}
    </div>
  );
}
