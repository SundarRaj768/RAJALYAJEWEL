import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, Download, Share, SquarePlus, X } from 'lucide-react';
import { installApp, useInstallState } from './app';

/**
 * "Install the app": the browser's own install dialog where there is one (Android, desktop Chrome/Edge);
 * on iPhone and iPad, the two steps to add it to the Home Screen. Hidden once installed.
 */
export function InstallApp({ className = '', tone = 'night', label = 'Install the app' }: { className?: string; tone?: 'night' | 'light'; label?: string }) {
  const st = useInstallState();
  const [steps, setSteps] = useState(false);
  if (st === 'installed' || st === 'none') return null;
  const look = tone === 'night'
    ? 'border-on-night/30 text-on-night hover:border-gold hover:text-gold-light'
    : 'border-a-border text-a-text hover:border-a-accent';
  return (
    <>
      <button type="button" data-testid="install-app"
        onClick={() => (st === 'prompt' ? void installApp() : setSteps(true))}
        className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[13.5px] font-medium ${look} ${className}`}>
        <Download size={16} aria-hidden="true" /> {label}
      </button>
      {createPortal(<AnimatePresence>
        {steps && (
          <motion.div className="fixed inset-0 z-[200] flex items-end justify-center bg-black/45 p-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:items-center" onClick={() => setSteps(false)}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div role="dialog" aria-modal="true" aria-labelledby="install-title" data-testid="install-steps" onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm rounded-3xl bg-[#fffaf6] p-6 text-[#2a1d17] shadow-2xl"
              initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }} transition={{ type: 'spring', damping: 26, stiffness: 260 }}>
              <button type="button" onClick={() => setSteps(false)} aria-label="Close" className="absolute top-3 right-3 grid h-10 w-10 place-items-center rounded-full hover:bg-black/5"><X size={18} /></button>
              <img src="/icons/icon-192.png" alt="" className="h-14 w-14 rounded-2xl" />
              <h2 id="install-title" className="mt-3 font-serif text-[22px]">Add Rajalya Jewel to your Home Screen</h2>
              <ol className="mt-4 grid gap-3 text-[14.5px]">
                <li className="flex items-start gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#8f3a5a]/10 text-[#8f3a5a]"><Share size={16} aria-hidden="true" /></span>
                  <span>Close this box, then tap Safari's own <strong>Share</strong> button: the square with an arrow in Safari's bar (bottom of the screen on iPhone, top on iPad). If you don't see it, tap <strong>•••</strong> first.</span></li>
                <li className="flex items-start gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#8f3a5a]/10 text-[#8f3a5a]"><SquarePlus size={16} aria-hidden="true" /></span>
                  <span>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</span></li>
              </ol>
              <p className="mt-4 text-[12.5px] text-[#7a6a62]">These buttons are part of Safari, not this page. Open the app from the Home Screen to get order notifications on iPhone and iPad.</p>
              <button type="button" onClick={() => setSteps(false)} data-testid="install-steps-ok"
                className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#8f3a5a] text-[15px] font-medium text-white">
                Got it <ArrowDown size={16} aria-hidden="true" />
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>, document.body)}
    </>
  );
}
