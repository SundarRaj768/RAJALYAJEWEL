import type { SVGProps } from 'react';
import type { StudioCategory } from '../state/lookStore';

const base: SVGProps<SVGSVGElement> = {
  viewBox: '0 0 32 32',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.4,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

/** Line icons for the studio rail, drawn to match the gold outline style. */
export function CategoryIcon({ id, size = 28 }: { id: StudioCategory; size?: number }) {
  const p = { ...base, width: size, height: size };
  switch (id) {
    case 'necklaces':
      return (
        <svg {...p}>
          <path d="M6 6c0 9 4.5 14 10 14s10-5 10-14" />
          <path d="M9 12.5l1.6 1M23 12.5l-1.6 1M12 16.6l1.2 1.2M20 16.6l-1.2 1.2" />
          <path d="M16 20l-2.6 3.2L16 27l2.6-3.8z" />
        </svg>
      );
    case 'earrings':
      return (
        <svg {...p}>
          <circle cx="10" cy="6" r="1.6" /><circle cx="22" cy="6" r="1.6" />
          <path d="M10 7.6v2.2M22 7.6v2.2" />
          <path d="M10 9.8c-2.8 2.4-3.6 6-3.2 8.6.4 2.6 6 2.6 6.4 0 .4-2.6-.4-6.2-3.2-8.6z" />
          <path d="M22 9.8c-2.8 2.4-3.6 6-3.2 8.6.4 2.6 6 2.6 6.4 0 .4-2.6-.4-6.2-3.2-8.6z" />
          <path d="M8 22.5v2M10 22.8v2.6M12 22.5v2M20 22.5v2M22 22.8v2.6M24 22.5v2" />
        </svg>
      );
    case 'bangles':
      return (
        <svg {...p}>
          <ellipse cx="16" cy="13" rx="11" ry="5" />
          <ellipse cx="16" cy="19" rx="11" ry="5" />
          <path d="M5 13v6M27 13v6" />
        </svg>
      );
    case 'rings':
      return (
        <svg {...p}>
          <ellipse cx="16" cy="20" rx="9" ry="7" />
          <ellipse cx="16" cy="20" rx="6.4" ry="4.8" />
          <path d="M12 9.5h8l2 3-6 4-6-4z" />
          <path d="M12 9.5l4 7 4-7M10 12.5h12" />
        </svg>
      );
    case 'bracelets':
      return (
        <svg {...p}>
          <ellipse cx="16" cy="17" rx="11.5" ry="6.5" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const a = Math.PI * (0.08 + (i * 0.84) / 6);
            return <circle key={i} cx={16 - Math.cos(a) * 11.5} cy={17 + Math.sin(a) * 6.5} r="1.5" />;
          })}
        </svg>
      );
    case 'bridal':
      return (
        <svg {...p}>
          <path d="M5 5c0 7 4.8 11 11 11s11-4 11-11" />
          <path d="M8 6c0 9 3.6 15 8 15s8-6 8-15" />
          <path d="M16 21l-2 2.6L16 27l2-3.4z" />
          <path d="M7 12v4M25 12v4M6 16h2M24 16h2" />
        </svg>
      );
    case 'looks':
      return (
        <svg {...p}>
          <rect x="7" y="4" width="18" height="24" rx="9" />
          <circle cx="16" cy="12" r="3.4" />
          <path d="M10 25c.8-4.4 3.2-7 6-7s5.2 2.6 6 7" />
        </svg>
      );
    default:
      return (
        <svg {...p}>
          <path d="M16 4l3.4 7 7.6 1-5.5 5.3 1.3 7.7L16 21.4 9.2 25l1.3-7.7L5 12l7.6-1z" />
        </svg>
      );
  }
}
