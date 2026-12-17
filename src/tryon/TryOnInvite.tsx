import { motion, useReducedMotion } from 'framer-motion';
import { ScanFace } from 'lucide-react';
import { openTryOn } from './route';

/** Homepage entry to Virtual Try-On. */
export function TryOnInvite() {
  const reduced = useReducedMotion();
  return (
    <section className="bg-day px-5 py-14 md:py-20" aria-labelledby="tryon-title" data-testid="try-on-invite">
      <motion.div className="mx-auto flex max-w-5xl flex-col items-start gap-5 rounded-[28px] border border-gold/30 bg-soft p-7 md:flex-row md:items-center md:justify-between md:p-10"
        initial={reduced ? false : { opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
        <div>
          <p className="text-[11px] tracking-[0.3em] text-gold-dark uppercase">New · Virtual Try-On</p>
          <h2 id="tryon-title" className="mt-2 font-serif text-[34px] leading-tight text-ink md:text-[42px]">See it on you, before you buy</h2>
          <p className="mt-2 max-w-xl text-[15px] text-ink/80">Try them on our model, on your own photo, or live with your camera. Everything happens on your device; nothing is uploaded.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => openTryOn(null, 'camera')} className="btn-gold inline-flex min-h-12 items-center gap-2 px-6"><ScanFace size={18} aria-hidden="true" /> Try on live</button>
          <button type="button" onClick={() => openTryOn(null, 'model')} className="inline-flex min-h-12 items-center rounded-full border border-ink/25 px-6 text-[14px] font-medium text-ink hover:border-gold">On our model</button>
        </div>
      </motion.div>
    </section>
  );
}
