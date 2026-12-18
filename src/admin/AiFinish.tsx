import { useEffect, useRef, useState } from 'react';
import { Button, Modal } from './ui';

export interface FinishInputs {
  /** the model wearing the piece as placed (under 512 px a side) */
  scene: Blob;
  /** the piece alone (under 512 px a side) */
  piece: Blob;
  /** the same picture as `scene`, larger, to compare with */
  before: string;
}

/**
 * "AI finish": sends our picture of the model wearing the piece to the site's /api/enhance (free
 * Cloudflare Workers AI) and shows what comes back beside the original. It is a preview for the
 * owner: nothing here is shown to shoppers.
 */
export function AiFinish({ kind, inputs, token, onClose }: { kind: string; inputs: () => Promise<FinishInputs>; token: () => Promise<string | null>; onClose: () => void }) {
  const [before, setBefore] = useState<string | null>(null);
  const [after, setAfter] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secs, setSecs] = useState<number | null>(null);
  const run = useRef(0);

  async function go() {
    const id = ++run.current;
    setAfter(null); setError(null); setSecs(0);
    const started = Date.now();
    const tick = setInterval(() => { if (run.current === id) setSecs(Math.round((Date.now() - started) / 1000)); }, 1000);
    try {
      const x = await inputs();
      if (run.current !== id) return;
      setBefore(x.before);
      const form = new FormData();
      form.append('scene', x.scene, 'scene.jpg');
      form.append('piece', x.piece, 'piece.jpg');
      form.append('kind', kind);
      const t = await token();
      const res = await fetch('/api/enhance', { method: 'POST', headers: t ? { Authorization: `Bearer ${t}` } : {}, body: form }).catch(() => null);
      const body = (await res?.json().catch(() => null)) as { image?: string; error?: string } | null;
      if (run.current !== id) return;
      if (!res?.ok || !body?.image) throw new Error(body?.error ?? (res?.status === 404 ? 'AI finishing works on the live website only.' : 'The AI could not finish this photo. Please try again.'));
      setAfter(body.image);
    } catch (e) {
      if (run.current === id) setError((e as Error).message);
    } finally {
      clearInterval(tick);
      if (run.current === id) setSecs(null);
    }
  }
  useEffect(() => { void go(); return () => { run.current++; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal wide open title="AI finish (free preview)" onClose={onClose}
      footer={<>
        {after && <a className="inline-flex min-h-10 items-center justify-center rounded-full border border-a-border bg-a-surface px-4 text-[13.5px] font-medium text-a-text hover:border-a-accent" href={after} download="ai-finish.jpg">Download</a>}
        <Button disabled={secs !== null} onClick={() => void go()}>Try again</Button>
        <Button tone="primary" onClick={onClose}>Close</Button>
      </>}>
      <div className="grid gap-3" data-testid="ai-finish">
        <div className="grid grid-cols-2 gap-3">
          <figure className="grid gap-1">
            <figcaption className="text-[12px] text-a-muted">Now (the real photo placed on her)</figcaption>
            {before ? <img src={before} alt="The piece placed on the model" className="w-full rounded-xl" /> : <div className="aspect-[0.64] w-full animate-pulse rounded-xl bg-a-raised" />}
          </figure>
          <figure className="grid gap-1">
            <figcaption className="text-[12px] text-a-muted">AI finish</figcaption>
            {after ? <img src={after} alt="The AI finished photo" className="w-full rounded-xl" data-testid="ai-finish-result" />
              : <div className="grid aspect-[0.64] w-full place-items-center rounded-xl bg-a-raised p-4 text-center text-[13px] text-a-muted">
                  {error ? <span className="text-a-danger" role="alert">{error}</span> : <span aria-live="polite">Making the photo… {secs ?? 0} s<br />(usually 10–20 seconds)</span>}
                </div>}
          </figure>
        </div>
        <p className="text-[12px] text-a-muted">Check every detail against the real piece: an AI can change small details (motifs, stones, pearls). This preview is not shown in the shop. Free: about 100 photos a day.</p>
      </div>
    </Modal>
  );
}
