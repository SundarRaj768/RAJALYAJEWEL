import { AnimatePresence, motion } from 'framer-motion';
import { useStore } from '../state/StoreContext';
import { asset } from '../utils/format';

/** Product image that arcs from where "Add to Bag" was pressed into the bag icon. */
export function FlyToBag() {
  const { flight, finishFlight } = useStore();
  const target = flight?.to;
  const sx = flight ? flight.from.left + flight.from.width / 2 - 70 : 0;
  const sy = flight ? flight.from.top + flight.from.height / 2 - 70 : 0;

  return (
    <AnimatePresence>
      {flight && target && (
        <motion.img
          key={flight.id}
          src={asset(flight.image)}
          alt=""
          aria-hidden="true"
          className="pointer-events-none fixed z-[90] object-contain drop-shadow-xl"
          initial={{
            left: sx,
            top: sy,
            width: 140,
            height: 140,
            opacity: 1,
            rotate: 0,
          }}
          animate={{
            left: [sx, (sx + target.left) / 2 - 30, target.left + target.width / 2 - 14],
            top: [sy, Math.min(sy, target.top) - 60, target.top + target.height / 2 - 14],
            width: [140, 100, 28],
            height: [140, 100, 28],
            rotate: [0, -12, 0],
            opacity: [1, 1, 0.4],
          }}
          transition={{ duration: 0.85, ease: [0.5, 0, 0.3, 1], times: [0, 0.45, 1] }}
          onAnimationComplete={finishFlight}
        />
      )}
    </AnimatePresence>
  );
}
