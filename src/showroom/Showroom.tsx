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

export function Showroom({ revealed }: { revealed: boolean }) {
  const site = useSiteSettings();
  const { category, selectCategory, productIndex, setProductIndex, wearId } = useShowroom();
  const mobile = useIsMobile();
  const reduced = usePrefersReducedMotion();
  const { touch } = useDeviceProfile();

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
