import type { CategoryId } from '../types';

/** All showroom coordinates are in a 1600 x 900 stage. */
export const STAGE_W = 1600;
export const STAGE_H = 900;

export type DisplayKind = 'cabinet' | 'pedestal' | 'model';

export interface DisplaySpot {
  category: CategoryId;
  kind: DisplayKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** camera focus point and zoom */
  focus: { x: number; y: number; zoom: number };
}

export const DISPLAYS: DisplaySpot[] = [
  { category: 'necklaces', kind: 'cabinet', x: 90, y: 256, w: 180, h: 360, focus: { x: 180, y: 410, zoom: 1.9 } },
  { category: 'earrings', kind: 'cabinet', x: 390, y: 256, w: 180, h: 360, focus: { x: 480, y: 410, zoom: 1.9 } },
  { category: 'rings', kind: 'cabinet', x: 1030, y: 256, w: 180, h: 360, focus: { x: 1120, y: 410, zoom: 1.9 } },
  { category: 'bangles', kind: 'cabinet', x: 1330, y: 256, w: 180, h: 360, focus: { x: 1420, y: 410, zoom: 1.9 } },
  { category: 'bracelets', kind: 'pedestal', x: 355, y: 654, w: 150, h: 206, focus: { x: 430, y: 700, zoom: 2.1 } },
  { category: 'new-arrivals', kind: 'pedestal', x: 1095, y: 654, w: 150, h: 206, focus: { x: 1170, y: 700, zoom: 2.1 } },
  // centre arch: the model's portrait framed by the arch, with a bridal counter in front
  { category: 'bridal', kind: 'model', x: 620, y: 135, w: 360, h: 515, focus: { x: 800, y: 390, zoom: 1.55 } },
];

/** Camera focus when a piece is shown on the model photo. */
export const MODEL_FOCUS = { x: 780, y: 350, zoom: 2 };

/** Product slots inside a cabinet, in cabinet units (180 x 360). */
export const CABINET_SLOTS = [
  { x: 90, y: 52, s: 74 },
  { x: 52, y: 140, s: 60 },
  { x: 128, y: 140, s: 60 },
  { x: 90, y: 222, s: 62 },
];

export interface Viewport {
  w: number;
  h: number;
}

/** Scale that makes the stage cover the viewport. */
export const coverScale = (vp: Viewport) => Math.max(vp.w / STAGE_W, vp.h / STAGE_H);

/**
 * Camera transform (applied to an element with transform-origin 0 0 inside the
 * cover-scaled stage) that puts `point` at the fraction (fx, fy) of the viewport.
 */
export function cameraFor(
  vp: Viewport,
  point: { x: number; y: number },
  zoom: number,
  fx = 0.5,
  fy = 0.5,
) {
  const base = coverScale(vp);
  const left = (vp.w - STAGE_W * base) / 2;
  const top = (vp.h - STAGE_H * base) / 2;
  let x = (fx * vp.w - left) / base - zoom * point.x;
  let y = (fy * vp.h - top) / base - zoom * point.y;
  // keep the stage covering the viewport
  const minX = (vp.w - left) / base - STAGE_W * zoom;
  const maxX = -left / base;
  const minY = (vp.h - top) / base - STAGE_H * zoom;
  const maxY = -top / base;
  x = Math.min(maxX, Math.max(minX, x));
  y = Math.min(maxY, Math.max(minY, y));
  return { x, y, scale: zoom };
}
