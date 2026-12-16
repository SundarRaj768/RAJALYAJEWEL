import type { Transition, Variants } from 'framer-motion';

export const silk: Transition = { duration: 0.7, ease: [0.22, 1, 0.36, 1] };

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: silk },
};

export const stagger = (gap = 0.08, delay = 0): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: gap, delayChildren: delay } },
});

export const panelSlide: Variants = {
  hidden: { opacity: 0, x: 60 },
  show: { opacity: 1, x: 0, transition: { ...silk, duration: 0.8 } },
  exit: { opacity: 0, x: 40, transition: { duration: 0.35 } },
};
