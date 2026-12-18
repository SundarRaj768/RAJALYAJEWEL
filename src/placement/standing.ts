import { pickModel } from './models';
import type { ModelId } from './models';
import { safeStorage } from '../utils/format';

/**
 * The standing models: two photos (no jewellery, neck, ears and one hand clear) that every
 * try-on piece is put on in the showroom. Each visit shows one of them and the next visit the
 * other, like the look photos. Their face, ears, neck hollow and hand were measured once with the
 * site's own face, pose and hand landmarkers (1080 × 1690 px); nothing runs on the visitor's device
 * to show them.
 */
export interface Calibration {
  width: number; height: number;
  faceHeight: number; faceWidth: number;
  rightLobe: { x: number; y: number }; leftLobe: { x: number; y: number };
  /** how much of her left ear shows (0 hidden by hair, 1 fully) */
  leftVisible: number;
  chin: { x: number; y: number }; neck: { x: number; y: number };
  neckAngle: number; shoulderWidth: number;
  roll: number; yaw: number;
  hand: {
    wrist: { x: number; y: number; angle: number; width: number };
    rings: Record<'index' | 'middle' | 'ring' | 'little', { x: number; y: number; angle: number; width: number }>;
  };
}

export interface StandingModel {
  id: ModelId; image: string; medium: string; thumb: string; blur: string; width: number; height: number;
  /** her face as shares of the photo, for centring the stage on her */
  face: { x: number; y: number; w: number };
  cal: Calibration;
}

const W = 1080, H = 1690;

export const STANDING: Record<ModelId, StandingModel> = {
  a: {
    id: 'a', image: '/images/preview/stand-a.webp', medium: '/images/preview/stand-a-md.webp',
    thumb: '/images/preview/stand-a-thumb.webp', blur: '/images/preview/stand-a-blur.webp', width: W, height: H,
    face: { x: 0.53, y: 0.3, w: 0.3 },
    cal: {
      width: W, height: H, faceHeight: 384.1, faceWidth: 311.5,
      rightLobe: { x: 411.1, y: 534.5 }, leftLobe: { x: 739.3, y: 567 }, leftVisible: 0,
      chin: { x: 605.1, y: 734.8 }, neck: { x: 538.7, y: 848.3 }, neckAngle: 0.033, shoulderWidth: 696.9,
      roll: 0.126, yaw: 1,
      hand: {
        wrist: { x: 905.9, y: 1084.7, angle: -3.161, width: 150.3 },
        rings: {
          index: { x: 906.8, y: 872.4, angle: -3.871, width: 32.5 }, middle: { x: 874.4, y: 889.8, angle: -3.946, width: 32.5 },
          ring: { x: 843.8, y: 913.4, angle: -3.905, width: 32.5 }, little: { x: 813.1, y: 943, angle: -3.811, width: 26.5 },
        },
      },
    },
  },
  b: {
    id: 'b', image: '/images/preview/stand-b.webp', medium: '/images/preview/stand-b-md.webp',
    thumb: '/images/preview/stand-b-thumb.webp', blur: '/images/preview/stand-b-blur.webp', width: W, height: H,
    face: { x: 0.56, y: 0.3, w: 0.32 },
    cal: {
      width: W, height: H, faceHeight: 398.8, faceWidth: 344.3,
      rightLobe: { x: 443.8, y: 581.6 }, leftLobe: { x: 763.2, y: 533.1 }, leftVisible: 0.4,
      chin: { x: 679.7, y: 740 }, neck: { x: 585.6, y: 843.5 }, neckAngle: 0.118, shoulderWidth: 697.1,
      roll: -0.242, yaw: 0.53,
      hand: {
        wrist: { x: 937.7, y: 1126.8, angle: -2.979, width: 134.6 },
        rings: {
          index: { x: 969.1, y: 904.9, angle: -3.775, width: 29.1 }, middle: { x: 936.8, y: 918, angle: -3.951, width: 29.1 },
          ring: { x: 906.1, y: 936.4, angle: -3.947, width: 29.1 }, little: { x: 874.7, y: 961.8, angle: -3.912, width: 23.7 },
        },
      },
    },
  },
};

/**
 * The live site always uses the standing models. The offline demo keeps the first photo (its
 * sample pieces were placed on it by hand) unless `ai-standing` is set, which the tests use.
 */
export const USE_STANDING = !!import.meta.env.VITE_SUPABASE_URL || safeStorage('local')?.getItem('ai-standing') === '1';

/** This visit's standing model. */
export const standing: StandingModel = STANDING[pickModel()];
