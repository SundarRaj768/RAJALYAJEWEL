import { useRef, useState } from 'react';
import type { PointerEvent as RPointerEvent } from 'react';
import { getProduct } from '../data/catalog';
import { usePlacements, validatePlacements } from '../placement';
import type { LookConfig, LookPiece } from '../types';
import { asset } from '../utils/format';

/**
 * DEVELOPMENT ONLY. Opened with ?placement while running `npm run dev`.
 * Mark where each real piece sits in its look photo (drives the camera
 * framing, hotspots and product crops), then export looks.json.
 * Never bundled into production builds (guarded by import.meta.env.DEV).
 */
export default function PlacementTool() {
  const { config, updatePiece, reset, setConfig } = usePlacements();
  const [lookId, setLookId] = useState(config.order[0]);
  const look = config.looks[lookId] ?? config.looks[config.order[0]];
  const [productId, setProductId] = useState(look.pieces[0]?.productId ?? '');
  const [exported, setExported] = useState('');
  const [importText, setImportText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const piece = look.pieces.find((p) => p.productId === productId) ?? look.pieces[0];
  const set = (patch: Partial<LookPiece>) => piece && updatePiece(lookId, piece.productId, patch);
  const clamp01 = (v: number) => +Math.min(1, Math.max(0, v)).toFixed(4);

  const onDown = (e: RPointerEvent) => {
    if (!piece) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: piece.x, py: piece.y };
  };
  const onMove = (e: RPointerEvent) => {
    if (!drag.current || !frame.current || !piece) return;
    const r = frame.current.getBoundingClientRect();
    set({ x: clamp01(Math.min(1 - piece.w, drag.current.px + (e.clientX - drag.current.x) / r.width)), y: clamp01(Math.min(1 - piece.h, drag.current.py + (e.clientY - drag.current.y) / r.height)) });
  };
  const onUp = () => { drag.current = null; };

  const doExport = () => {
    // the preview model is built by scripts/build-preview.py, not stored in looks.json
    const looks = Object.fromEntries(Object.entries(config.looks).filter(([id]) => config.order.includes(id)));
    const json = JSON.stringify({ ...config, looks }, null, 2);
    setExported(json);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'looks.json';
    a.click();
    URL.revokeObjectURL(url);
  };
  const doImport = (text: string) => {
    try {
      const parsed = JSON.parse(text) as LookConfig;
      const problems = validatePlacements(parsed);
      setErrors(problems);
      if (!problems.length) setConfig(parsed);
    } catch {
      setErrors(['The file is not valid JSON.']);
    }
  };

  const num = (k: 'x' | 'y' | 'w' | 'h', label: string) => (
    <label className="grid grid-cols-[28px_1fr_70px] items-center gap-2 text-[12px]">
      {label}
      <input type="range" min={0} max={1} step={0.002} value={piece?.[k] ?? 0} onChange={(e) => set({ [k]: clamp01(+e.target.value) })} />
      <input type="number" step={0.001} min={0} max={1} value={piece?.[k] ?? 0} onChange={(e) => set({ [k]: clamp01(+e.target.value) })} className="rounded border border-ink/20 px-1" data-testid={`pt-${k}`} />
    </label>
  );

  return (
    <div className="fixed inset-0 z-[200] grid grid-cols-[minmax(0,1fr)_360px] bg-day text-ink" data-testid="placement-tool">
      <div className="grid place-items-center overflow-auto bg-[#2a2018] p-6">
        <div ref={frame} className="relative h-[86vh]" style={{ aspectRatio: `${look.width} / ${look.height}` }}>
          <img src={asset(look.image)} alt="" className="absolute inset-0 h-full w-full select-none" draggable={false} />
          {look.pieces.map((p) => {
            const active = p.productId === piece?.productId;
            return (
              <div
                key={p.productId}
                onPointerDown={active ? onDown : () => setProductId(p.productId)}
                onPointerMove={active ? onMove : undefined}
                onPointerUp={active ? onUp : undefined}
                className={`absolute border-2 ${active ? 'cursor-move border-gold bg-gold/15' : 'cursor-pointer border-on-night/60 border-dashed'}`}
                style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: `${p.w * 100}%`, height: `${p.h * 100}%` }}
                data-testid={active ? 'pt-active-layer' : undefined}
                title={getProduct(p.productId)?.name}
              />
            );
          })}
        </div>
      </div>
      <aside className="space-y-4 overflow-y-auto p-5 text-[13px]">
        <div>
          <h1 className="font-serif text-[26px]">Look placement</h1>
          <p className="text-ink/70">Development tool. Drag the gold box onto the piece in the photo. Coordinates are fractions of the photo.</p>
        </div>
        <label className="block">Look photo
          <select value={lookId} onChange={(e) => { setLookId(e.target.value); setProductId(config.looks[e.target.value].pieces[0]?.productId ?? ''); }} className="mt-1 block w-full rounded border border-ink/20 p-2" data-testid="pt-look">
            {config.order.map((id) => <option key={id} value={id}>{config.looks[id].title}</option>)}
          </select>
        </label>
        <label className="block">Piece
          <select value={piece?.productId} onChange={(e) => setProductId(e.target.value)} className="mt-1 block w-full rounded border border-ink/20 p-2" data-testid="pt-product">
            {look.pieces.map((p) => <option key={p.productId} value={p.productId}>{getProduct(p.productId)?.name ?? p.productId}</option>)}
          </select>
        </label>
        <div className="space-y-2">{num('x', 'x')}{num('y', 'y')}{num('w', 'w')}{num('h', 'h')}</div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!piece?.hotspot} onChange={(e) => set({ hotspot: e.target.checked })} /> Show hotspot on the photo</label>
        <div className="flex gap-2">
          <button type="button" onClick={doExport} className="btn-gold min-h-10 flex-1" data-testid="pt-export">Export looks.json</button>
          <button type="button" onClick={reset} className="min-h-10 rounded-full border border-ink/25 px-4">Reset</button>
        </div>
        {exported && <textarea readOnly value={exported} className="h-28 w-full rounded border border-ink/20 p-2 font-mono text-[11px]" aria-label="Exported JSON" />}
        <div className="space-y-2 border-t border-ink/10 pt-4">
          <p className="font-medium">Import</p>
          <input type="file" accept="application/json" onChange={async (e) => { const f = e.target.files?.[0]; if (f) doImport(await f.text()); }} />
          <textarea value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="…or paste JSON" className="h-24 w-full rounded border border-ink/20 p-2 font-mono text-[11px]" data-testid="pt-import-text" />
          <button type="button" onClick={() => doImport(importText)} className="min-h-10 w-full rounded-full border border-ink/25" data-testid="pt-import">Import pasted JSON</button>
          {errors.length > 0 && (
            <ul className="rounded bg-red-50 p-2 text-[12px] text-red-800" data-testid="pt-errors">
              {errors.slice(0, 8).map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
        </div>
        <p className="text-[12px] text-ink/60">After exporting, copy the boxes into scripts/catalog.mjs and run <code>npm run assets</code> to re-crop product images.</p>
      </aside>
    </div>
  );
}
