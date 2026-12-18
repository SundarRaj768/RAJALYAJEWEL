import { useRef, useState } from 'react';
import { Copy, Trash2, Upload } from 'lucide-react';
import type { MediaAsset, MediaKind } from '../../api';
import { asset } from '../../utils/format';
import { prepareImage } from '../image';
import { useApi, useSession } from '../session';
import { Button, Empty, ErrorNote, Modal, PageHeader, Select, Skeleton, TextInput, useConfirm, useLoad, useToast } from '../ui';

export const KIND_LABEL: Record<MediaKind, string> = { product: 'Product photos', jewellery: 'Jewellery cut-outs', model: 'Model photos', showroom: 'Showroom', brand: 'Brand & logo' };

const kb = (n: number | null) => (n == null ? '' : n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

/** Upload button shared by the library and pickers. */
export function UploadButton({ kind, onDone, label = 'Upload photos' }: { kind: MediaKind; onDone: (m: MediaAsset[]) => void; label?: string }) {
  const api = useApi();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const done: MediaAsset[] = [];
    for (const f of Array.from(files).slice(0, 12)) {
      try {
        const img = await prepareImage(f, kind);
        if (kind === 'jewellery' && !img.hasAlpha) toast('error', `${f.name}: no transparent background. Cut-outs need a transparent PNG or WebP.`);
        const m = await api.uploadMedia(img.blob, { name: f.name.replace(/\.[^.]+$/, ''), kind, alt: '', width: img.width, height: img.height, type: img.type });
        done.push(m);
      } catch (e) {
        toast('error', `${f.name}: ${(e as Error).message}`);
      }
    }
    setBusy(false);
    if (input.current) input.current.value = '';
    if (done.length) {
      toast('ok', `${done.length} photo${done.length > 1 ? 's' : ''} added`);
      onDone(done);
    }
  }
  return (
    <>
      <input ref={input} type="file" accept="image/webp,image/jpeg,image/png" multiple hidden onChange={(e) => onFiles(e.target.files)} data-testid={`upload-${kind}`} />
      <Button tone="primary" busy={busy} icon={<Upload size={16} />} onClick={() => input.current?.click()}>{label}</Button>
    </>
  );
}

/** Choose a photo from the library (or upload one). */
export function MediaPicker({ open, kind, onClose, onPick }: { open: boolean; kind: MediaKind; onClose: () => void; onPick: (m: MediaAsset) => void }) {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useLoad(() => (open ? api.listMedia(kind) : Promise.resolve([])), [open, kind]);
  const canDelete = can('catalogue.delete');
  async function remove(m: MediaAsset) {
    if (!(await confirm({ title: 'Delete this photo?', body: 'It is removed from the library and from storage for good. A photo a product or try-on still uses cannot be deleted.', confirm: 'Delete', danger: true }))) return;
    try {
      await api.deleteMedia(m.id);
      toast('ok', 'Photo deleted');
      list.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    }
  }
  return (
    <Modal wide open={open} title={`Choose from ${KIND_LABEL[kind].toLowerCase()}`} onClose={onClose} footer={can('catalogue.write') && <UploadButton kind={kind} onDone={(m) => { onPick(m[0]); onClose(); }} label="Upload new" />}>
      {list.loading ? <Skeleton className="h-48" /> : !list.data?.length ? <Empty title="No photos yet">Upload one to start.</Empty> : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {list.data.map((m) => (
            <li key={m.id} className="relative">
              <button type="button" onClick={() => { onPick(m); onClose(); }} className="group block w-full overflow-hidden rounded-xl border border-a-border hover:border-a-accent" title={m.name}>
                <img src={asset(m.url)} alt={m.alt || m.name} loading="lazy" className={`aspect-square w-full object-contain ${kind === 'jewellery' ? 'bg-[repeating-conic-gradient(#f3e7ec_0_25%,#fff_0_50%)] bg-[length:16px_16px]' : 'bg-a-raised'}`} />
                <span className="block truncate px-2 py-1 text-left text-[11.5px] text-a-muted group-hover:text-a-text">{m.name}</span>
              </button>
              {canDelete && (
                <button type="button" onClick={() => void remove(m)} aria-label={`Delete ${m.name}`} title="Delete this photo" data-testid="media-delete"
                  className="absolute right-1.5 top-1.5 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-a-danger shadow ring-1 ring-a-border hover:bg-a-danger hover:text-white">
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export default function Media() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const [kind, setKind] = useState<MediaKind | 'all'>('all');
  const list = useLoad(() => api.listMedia(kind === 'all' ? undefined : kind), [kind]);
  const [edit, setEdit] = useState<MediaAsset | null>(null);
  const [busy, setBusy] = useState(false);

  async function saveEdit() {
    if (!edit) return;
    setBusy(true);
    try {
      await api.updateMedia(edit.id, { name: edit.name, alt: edit.alt, kind: edit.kind });
      toast('ok', 'Photo details saved');
      setEdit(null);
      list.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(m: MediaAsset) {
    if (!(await confirm({ title: 'Delete this photo?', body: 'It is removed from the library and from storage. Photos used by a product, pose or placement cannot be deleted.', confirm: 'Delete', danger: true }))) return;
    try {
      await api.deleteMedia(m.id);
      toast('ok', 'Photo deleted');
      setEdit(null);
      list.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    }
  }

  return (
    <>
      <PageHeader
        title="Media library"
        sub="Product photos, jewellery cut-outs and model photos. Photos are resized in your browser before upload; faces are never edited."
        actions={can('catalogue.write') && <UploadButton kind={kind === 'all' ? 'product' : kind} onDone={() => list.reload()} />}
      />
      <div role="tablist" aria-label="Photo type" className="mb-4 flex flex-wrap gap-2">
        {(['all', ...Object.keys(KIND_LABEL)] as (MediaKind | 'all')[]).map((k) => (
          <button key={k} role="tab" aria-selected={kind === k} type="button" onClick={() => setKind(k)} className={`min-h-9 rounded-full px-4 text-[13px] ${kind === k ? 'bg-a-accent text-a-accent-ink' : 'border border-a-border bg-a-surface text-a-muted hover:text-a-text'}`}>
            {k === 'all' ? 'All' : KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <p className="mb-4 text-[12.5px] text-a-muted">Use only photos you own or have written permission to use. Jewellery cut-outs need a transparent background (PNG or WebP).</p>
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}
      {list.loading && !list.data ? <Skeleton className="h-64" /> : !list.data?.length ? (
        <Empty title="No photos here yet" action={can('catalogue.write') && <UploadButton kind={kind === 'all' ? 'product' : kind} onDone={() => list.reload()} label="Upload the first one" />} />
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="media-grid">
          {list.data.map((m) => (
            <li key={m.id} className="a-card overflow-hidden">
              <button type="button" className="block w-full" onClick={() => setEdit(m)} aria-label={`Details for ${m.name}`}>
                <img src={asset(m.url)} alt={m.alt || m.name} loading="lazy" className={`aspect-square w-full object-contain ${m.kind === 'jewellery' ? 'bg-[repeating-conic-gradient(#f3e7ec_0_25%,#fff_0_50%)] bg-[length:16px_16px]' : 'bg-a-raised'}`} />
              </button>
              <div className="px-3 py-2">
                <p className="truncate text-[12.5px] font-medium" title={m.name}>{m.name || 'Untitled'}</p>
                <p className="text-[11.5px] text-a-muted">{KIND_LABEL[m.kind]}{m.width ? ` · ${m.width}×${m.height}` : ''} {kb(m.bytes)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal open={!!edit} title="Photo details" onClose={() => setEdit(null)} footer={
        <>
          {can('catalogue.delete') && edit && <Button tone="danger" icon={<Trash2 size={15} />} onClick={() => remove(edit)}>Delete</Button>}
          <Button onClick={() => setEdit(null)}>Close</Button>
          {can('catalogue.write') && <Button tone="primary" busy={busy} onClick={saveEdit}>Save</Button>}
        </>
      }>
        {edit && (
          <div className="grid gap-4">
            <img src={asset(edit.url)} alt="" className="max-h-64 w-full rounded-xl bg-a-raised object-contain" />
            <TextInput label="Name" value={edit.name} disabled={!can('catalogue.write')} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            <TextInput label="Description for screen readers (alt text)" value={edit.alt} maxLength={200} disabled={!can('catalogue.write')} onChange={(e) => setEdit({ ...edit, alt: e.target.value })} />
            <Select label="Type" value={edit.kind} disabled={!can('catalogue.write')} onChange={(e) => setEdit({ ...edit, kind: e.target.value as MediaKind })}>
              {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
            <Button icon={<Copy size={15} />} onClick={() => { void navigator.clipboard?.writeText(edit.url).then(() => toast('ok', 'Link copied'), () => toast('error', 'Copy is blocked here')); }}>Copy link</Button>
          </div>
        )}
      </Modal>
    </>
  );
}
