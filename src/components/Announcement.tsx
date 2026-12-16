import { useState } from 'react';
import { X } from 'lucide-react';
import { useSiteSettings } from '../state/siteSettings';
import { safeStorage } from '../utils/format';

const KEY = 'ai-announcement-closed';

/** The owner's published announcement (plain text), shown once per text until the visitor closes it. */
export function Announcement() {
  const text = useSiteSettings((s) => s.content.announcement);
  const [closed, setClosed] = useState(() => safeStorage('session')?.getItem(KEY) ?? '');
  if (!text || closed === text) return null;
  return (
    <div role="status" className="fixed inset-x-3 bottom-3 z-[60] mx-auto flex max-w-[560px] items-center gap-3 rounded-full border border-gold/30 bg-day/95 py-2 pr-2 pl-5 text-[13.5px] text-ink shadow-lg backdrop-blur" data-testid="announcement">
      <span className="min-w-0 flex-1">{text}</span>
      <button
        type="button"
        aria-label="Close announcement"
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full hover:bg-ink/5"
        onClick={() => {
          safeStorage('session')?.setItem(KEY, text);
          setClosed(text);
        }}
      >
        <X size={16} />
      </button>
    </div>
  );
}
