import { forwardRef, useState } from 'react';
import type { ImgHTMLAttributes } from 'react';
import { asset } from '../utils/format';

export const FALLBACK_IMAGE = 'images/fallback-product.webp';

/** <img> that swaps to a neutral "image coming soon" picture when its file is missing. */
export const SafeImage = forwardRef<HTMLImageElement, Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { src: string }>(
  function SafeImage({ src, onError, ...rest }, ref) {
    const [failed, setFailed] = useState<string | null>(null);
    const broken = failed === src;
    return (
      <img
        ref={ref}
        {...rest}
        src={asset(broken ? FALLBACK_IMAGE : src)}
        data-fallback={broken ? 'true' : undefined}
        onError={(e) => {
          if (!broken) setFailed(src);
          onError?.(e);
        }}
      />
    );
  },
);
