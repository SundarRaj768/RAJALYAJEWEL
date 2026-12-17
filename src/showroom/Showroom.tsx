import { AnimatePresence, motion } from 'framer-motion';
import { ShowroomStage } from './ShowroomStage';
import { CategoryNav } from './CategoryNav';
import { ProductPanel } from './ProductPanel';
import { MobileRail } from './MobileRail';
import { useShowroom } from '../state/ShowroomContext';
import { useIsMobile, usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { useDeviceProfile } from '../hooks/useDeviceProfile';
import { fadeUp, stagger } from '../animations/motion';
import { useSiteSettings } from '../state/siteSettings';
import { MirrorButton } from './MirrorButton';
import { useEffect, useState } from 'react';
import { Move3d } from 'lucide-react';
import { askTilt, tiltAvailable, tiltNeedsPermission } from './tilt';
import { safeStorage } from '../utils/format';

const TILT_KEY = 'ai-showroom-tilt';
/** Tilt is on by default where the browser allows it without asking (Android); iPhone asks once on a tap. */
function useTilt(enabled: boolean) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!enabled || !tiltAvailable()) return;
    const saved = safeStorage('local')?.getItem(TILT_KEY);
    if (saved === 'off') return;
    // where no question is needed it simply starts; iPhone and iPad refuse without a tap, so it waits for one
    if (!tiltNeedsPermission()) { setOn(true); return; }
    let live = true;
    askTilt().then((ok) => { if (live && ok) setOn(true); }).catch(() => {});
    return () => { live = false; };
  }, [enabled]);
  const toggle = async () => {
    if (on) { setOn(false); safeStorage('local')?.setItem(TILT_KEY, 'off'); return; }
    const ok = await askTilt();
    setOn(ok);
    safeStorage('local')?.setItem(TILT_KEY, ok ? 'on' : 'off');
  };
  return { on, toggle, available: enabled && tiltAvailable() };
}

export function Showroom({ revealed }: { revealed: boolean }) {
  const site = useSiteSettings();
  const { category, selectCategory, productIndex, setProductIndex, wearId } = useShowroom();
  const mobile = useIsMobile();
  const reduced = usePrefersReducedMotion();
  const { touch } = useDeviceProfile();
  const tilt = useTilt(touch && !reduced);

  if (mobile) {
    return (
      <section id="showroom" aria-label="Virtual showroom" className="relative bg-night pt-16">
        <div className="relative h-[56svh] min-h-[360px] overflow-hidden">
          <ShowroomStage
            category={category}
            onSelect={selectCategory}
            wearId={wearId}
            focusAt={{ x: 0.5, y: 0.52 }}
            parallax={false}
            tilt={tilt.on}
            reducedMotion={reduced}
            revealed={revealed}
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-night via-night/70 to-transparent" />
          <motion.div
            initial="hidden"
            animate={revealed && category === null ? 'show' : 'hidden'}
            variants={stagger(0.1, 0.6)}
            className="pointer-events-none absolute inset-x-5 bottom-4"
          >
            <motion.p variants={fadeUp} className="eyebrow">The virtual atelier</motion.p>
            <motion.h1 variants={fadeUp} className="font-serif text-[34px] leading-[1.05] text-on-night">
              Step inside {site.name}
            </motion.h1>
          </motion.div>
          {revealed && <MirrorButton className="absolute top-3 right-3 min-h-10 px-3 text-[12px]" />}
          {revealed && tilt.available && (
            <button type="button" onClick={() => void tilt.toggle()} aria-pressed={tilt.on} data-testid="tilt-toggle"
              aria-label={tilt.on ? 'Turn off tilt to look around' : 'Tilt your phone to look around'}
              className={`absolute top-3 left-3 inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-[12px] backdrop-blur ${tilt.on ? 'border-gold/70 bg-gold/20 text-gold-light' : 'border-on-night/30 bg-night/55 text-on-night'}`}>
              <Move3d size={15} aria-hidden="true" /> {tilt.on ? 'Tilt on' : 'Tilt to look'}
            </button>
          )}
        </div>
        <div className="pt-4">
          <CategoryNav active={category} onSelect={selectCategory} variant="chips" />
        </div>
        <MobileRail category={category} onIndex={setProductIndex} />
      </section>
    );
  }

  return (
    <section id="showroom" aria-label="Virtual showroom" className="relative h-[100svh] min-h-[640px] overflow-hidden bg-night">
      <ShowroomStage
        category={category}
        onSelect={selectCategory}
        wearId={wearId}
        focusAt={{ x: 0.32, y: 0.5 }}
        parallax={!touch}
        tilt={tilt.on}
        reducedMotion={reduced}
        revealed={revealed}
      />

      <AnimatePresence>
        {category === null && revealed && (
          <motion.div
            key="welcome"
            initial="hidden"
            animate="show"
            exit={{ opacity: 0, y: 10, transition: { duration: 0.3 } }}
            variants={stagger(0.12, 1.2)}
            className="glass-panel pointer-events-none absolute bottom-32 left-[5vw] max-w-[440px] rounded-[26px] p-7"
          >
            <motion.p variants={fadeUp} className="eyebrow">The virtual atelier</motion.p>
            <motion.h1 variants={fadeUp} className="mt-2 font-serif text-[clamp(38px,4vw,56px)] leading-[1.02] text-on-night">
              Step inside {site.name}
            </motion.h1>
            <motion.p variants={fadeUp} className="mt-3 text-[15px] leading-relaxed text-on-night/80">
              Walk the room, open a vitrine and see each piece up close. Choose a collection below or select any display.
            </motion.p>
            <motion.div variants={fadeUp} className="mt-4"><MirrorButton /></motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="pointer-events-none absolute top-24 right-[3vw] bottom-28 flex items-center">
        <AnimatePresence mode="wait">
          {category && (
            <ProductPanel
              key={category}
              category={category}
              index={productIndex}
              onIndex={setProductIndex}
              onClose={() => selectCategory(null)}
            />
          )}
        </AnimatePresence>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={revealed ? { opacity: 1, y: 0, transition: { delay: 1.1, duration: 0.8 } } : {}}
        className="absolute bottom-8 left-1/2 -translate-x-1/2"
      >
        <CategoryNav active={category} onSelect={selectCategory} variant="bar" />
      </motion.div>
    </section>
  );
}
