import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, Download, Share, SquarePlus, X } from 'lucide-react';
import { installApp, useInstallState } from './app';

/** Which browser on iPhone/iPad: the Share button sits in a different place, and in-app browsers cannot add apps. */
function appleBrowser(): 'safari' | 'chrome' | 'in-app' {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|Twitter/i.test(ua)) return 'in-app';
  if (/CriOS/.test(ua)) return 'chrome';
  return 'safari';
}

/**
 * "Install the app": the browser's own install dialog where there is one (Android, desktop Chrome/Edge);
 * on iPhone and iPad, the two steps to add it to the Home Screen. Hidden once installed.
 */
export function InstallApp({ className = '', tone = 'night', label = 'Install the app', appName = 'Rajalya Jewel', icon = '/icons/icon-192.png' }: {
  className?: string; tone?: 'night' | 'light'; label?: string; appName?: string; icon?: string;
}) {
  const st = useInstallState();
  const browser = appleBrowser();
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
              <img src={icon} alt="" className="h-14 w-14 rounded-2xl" />
              <h2 id="install-title" className="mt-3 font-serif text-[22px]">Add {appName} to your Home Screen</h2>
              {browser === 'in-app' && (
                <p className="mt-3 rounded-2xl bg-[#8f3a5a]/10 p-3 text-[13.5px]" data-testid="install-open-safari">You opened this inside another app (Instagram, WhatsApp…). First tap <strong>•••</strong> or the compass, then <strong>Open in Safari</strong>, and do the steps there.</p>
              )}
              <ol className="mt-4 grid gap-3 text-[14.5px]">
                <li className="flex items-start gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#8f3a5a]/10 text-[#8f3a5a]"><Share size={16} aria-hidden="true" /></span>
                  <span>{browser === 'chrome'
                    ? <>Close this box, then tap Chrome's <strong>Share</strong> button: the square with an arrow at the right of the address bar (or in the <strong>•••</strong> menu).</>
                    : <>Close this box, then tap Safari's <strong>Share</strong> button: the square with an arrow in Safari's bar (bottom of the screen on iPhone, top on iPad). If you don't see it, tap <strong>•••</strong> first.</>}</span></li>
                <li className="flex items-start gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#8f3a5a]/10 text-[#8f3a5a]"><SquarePlus size={16} aria-hidden="true" /></span>
                  <span>Scroll down, choose <strong>Add to Home Screen</strong>, keep <strong>Open as Web App</strong> on, then tap <strong>Add</strong>.</span></li>
              </ol>
              <p className="mt-4 text-[12.5px] text-[#7a6a62]">These buttons are part of the browser, not this page. Open the app from the Home Screen (sign in once there) to get order notifications on iPhone and iPad.</p>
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
