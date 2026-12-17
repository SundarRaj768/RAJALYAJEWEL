import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { preview, previewPhoto } from '../placement/preview';
import { brandFrame, brandFrameForEditing, tryOnAssets } from '../tryon/engine/assets';
import { NO_ADJUST, draw, layout } from '../tryon/engine/scene';
import { asset } from '../utils/format';

const cache = new Map<string, Promise<HTMLImageElement>>();
function load(src: string) {
  let p = cache.get(src);
  if (!p) {
    p = new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = asset(src); });
    cache.set(src, p);
  }
  return p;
}

/**
 * The brand model wearing a piece from its try-on image (no camera, no AI: her measured face and hand).
 * Used in the showroom arch for pieces that have no model photo of their own.
 */
export function BrandWear({ productId, className = '' }: { productId: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    const items = (tryOnAssets().get(productId) ?? []).map((a) => ({ asset: a, adjust: NO_ADJUST }));
    (async () => {
      const base = await load(preview.medium || preview.image);
      const imgs = new Map<string, HTMLImageElement>();
      await Promise.all(items.map(async (i) => { try { imgs.set(i.asset.src, await load(i.asset.src)); } catch { /* missing image: skipped */ } }));
      const c = ref.current;
      if (!live || !c) return;
      const w = base.naturalWidth, h = base.naturalHeight;
      c.width = w; c.height = h;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(base, 0, 0, w, h);
      const sx = w / preview.width, sy = h / preview.height;
      // her pinned placements where the Placement Studio has them, her measured hand for new rings and bracelets
      const frame = { ...brandFrame(sx, sy), hands: brandFrameForEditing(sx, sy).hands };
      draw(ctx, layout(items, frame), imgs);
      setReady(true);
    })().catch(() => {});
    return () => { live = false; };
  }, [productId]);
  return (
    <motion.canvas ref={ref} data-testid="brand-wear" data-product={productId} aria-hidden="true"
      initial={{ opacity: 0 }} animate={{ opacity: ready ? 1 : 0 }} transition={{ duration: 0.5 }}
      className={`h-full w-full object-cover ${className}`}
      // framed on her face (found when the pose photo was added), like every other model photo
      style={{ objectPosition: `${Math.round((previewPhoto.face?.x ?? 0.5) * 100)}% ${Math.round(Math.max(0, (previewPhoto.face?.y ?? 0.3) - 0.05) * 100)}%` }} />
  );
}
