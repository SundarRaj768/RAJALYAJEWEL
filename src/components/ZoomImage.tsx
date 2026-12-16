import { forwardRef, useState } from 'react';
import type { PointerEvent } from 'react';

interface Props {
  src: string;
  alt: string;
  className?: string;
  zoom?: number;
  eager?: boolean;
}

/** Image that magnifies toward the pointer on hover (no distortion, uniform scale). */
export const ZoomImage = forwardRef<HTMLDivElement, Props>(function ZoomImage(
  { src, alt, className = '', zoom = 1.6, eager = false },
  ref,
) {
  const [origin, setOrigin] = useState('50% 50%');
  const [active, setActive] = useState(false);
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    setOrigin(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`);
  };
  return (
    <div
      ref={ref}
      className={`relative overflow-hidden ${className}`}
      onPointerMove={onMove}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setActive(true)}
      onPointerLeave={() => setActive(false)}
    >
      <img
        src={src}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        className="h-full w-full object-cover transition-transform duration-500 ease-out"
        style={{ transformOrigin: origin, transform: active ? `scale(${zoom})` : 'scale(1)' }}
      />
    </div>
  );
});
