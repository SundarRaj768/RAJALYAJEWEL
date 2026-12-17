import { useState } from 'react';
import { Plus, ShieldCheck, Wand2 } from 'lucide-react';
import type { BrandModel, ModelPose } from '../../api';
import { asset } from '../../utils/format';
import { href, useApi, useSession } from '../session';
import { Badge, Button, Card, Empty, ErrorNote, Modal, PageHeader, Select, Skeleton, TextArea, TextInput, Toggle, useLoad, useToast } from '../ui';
import { MediaPicker } from './Media';
import { detectFaceBox } from '../faceBox';

type ModelDraft = Omit<BrandModel, 'id' | 'poses'>;
const blankModel: ModelDraft = { name: '', description: '', is_active: true, is_default: false, usage_permission_confirmed: false };

export default function Models() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const list = useLoad(() => api.listModels(), []);
  const [edit, setEdit] = useState<{ id?: string; d: ModelDraft } | null>(null);
  const [pose, setPose] = useState<{ id?: string; d: Omit<ModelPose, 'id' | 'status'> } | null>(null);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  // face finding for a newly chosen photo: 'finding' while the model runs in this browser
  const [faceState, setFaceState] = useState<'idle' | 'finding' | 'found' | 'none'>('idle');
  async function findFace(url: string) {
    setFaceState('finding');
    try {
      const face = await detectFaceBox(asset(url));
      setPose((cur) => (cur && cur.d.image_url === url ? { ...cur, d: { ...cur.d, face } } : cur));
      setFaceState(face ? 'found' : 'none');
    } catch {
      setFaceState('none');
    }
  }
  const editable = can('catalogue.write');

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast('ok', ok);
      list.reload();
      return true;
    } catch (e) {
      toast('error', (e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Brand models"
        sub="Photos of the brand's own models. Only clean photos (no jewellery worn) can carry jewellery in the Placement Studio. Faces are never generated, replaced or retouched."
        actions={editable && <Button tone="primary" icon={<Plus size={16} />} onClick={() => setEdit({ d: { ...blankModel } })}>Add model</Button>}
      />
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}
      {list.loading && !list.data ? <Skeleton className="h-72" /> : !list.data?.length ? <Empty title="No models yet" /> : (
        <div className="space-y-4">
          {list.data.map((m) => (
            <Card key={m.id} title={<span className="flex flex-wrap items-center gap-2">{m.name}{m.is_default && <Badge tone="accent">Shown on the website</Badge>}{!m.is_active && <Badge>Inactive</Badge>}</span>}
              actions={editable && (
                <div className="flex gap-2">
                  <Button onClick={() => { const { id, poses: _p, ...d } = m; void _p; setEdit({ id, d }); }}>Edit</Button>
                  <Button icon={<Plus size={15} />} onClick={() => { setFaceState('idle'); setPose({ d: { model_id: m.id, slug: '', label: '', kind: 'clean', image_url: null, medium_url: null, thumb_url: null, width: 1000, height: 1250 } }); }}>Add pose</Button>
                </div>
              )}>
              <p className="text-[13px] text-a-muted">{m.description}</p>
              <p className={`mt-2 flex items-center gap-2 text-[13px] ${m.usage_permission_confirmed ? 'text-a-ok' : 'text-a-warn'}`}>
                <ShieldCheck size={16} aria-hidden="true" />
                {m.usage_permission_confirmed ? 'Permission for commercial use is recorded.' : 'Permission for commercial use is not confirmed yet. Poses stay unpublished and the website keeps its built-in preview.'}
              </p>
              <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {m.poses.map((p) => (
                  <li key={p.id} className="overflow-hidden rounded-2xl border border-a-border" data-testid="pose-card">
                    {p.image_url ? <img src={asset(p.thumb_url ?? p.image_url)} alt={p.label} className="aspect-[4/5] w-full bg-a-raised object-cover" loading="lazy" /> : <div className="grid aspect-[4/5] place-items-center bg-a-raised text-[12px] text-a-muted">No photo</div>}
                    <div className="space-y-2 p-3">
                      <p className="text-[13px] font-medium">{p.label || p.slug}</p>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone={p.kind === 'clean' ? 'ok' : 'neutral'}>{p.kind === 'clean' ? 'Clean base' : 'Wearing jewellery'}</Badge>
                        <Badge tone={p.status === 'published' ? 'ok' : 'warn'}>{p.status}</Badge>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {p.kind === 'clean' && <a href={href('studio', p.id)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-a-border px-3 text-[12.5px] hover:border-a-accent"><Wand2 size={14} /> Placement Studio</a>}
                        {editable && (p.status === 'published'
                          ? <Button tone="ghost" busy={busy} onClick={() => run(() => api.setPoseStatus(p.id, 'draft'), 'Pose unpublished')}>Unpublish</Button>
                          : <Button tone="ghost" busy={busy} onClick={() => run(() => api.setPoseStatus(p.id, 'published'), 'Pose published')}>Publish</Button>)}
                        {editable && <Button tone="ghost" onClick={() => { const { id, status: _s, ...d } = p; void _s; setFaceState('idle'); setPose({ id, d }); }}>Edit</Button>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!edit} title={edit?.id ? 'Edit model' : 'New model'} onClose={() => setEdit(null)} footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button tone="primary" busy={busy} onClick={async () => { if (edit && (await run(() => api.saveModel(edit.d, edit.id), 'Model saved'))) setEdit(null); }}>Save</Button></>}>
        {edit && (
          <div className="grid gap-4">
            <TextInput label="Name (internal)" value={edit.d.name} onChange={(e) => setEdit({ ...edit, d: { ...edit.d, name: e.target.value } })} />
            <TextArea label="Notes" value={edit.d.description} onChange={(e) => setEdit({ ...edit, d: { ...edit.d, description: e.target.value } })} />
            <Toggle label="I have the model's written permission to use these photos commercially" hint="Required before any pose can be published on the website." checked={edit.d.usage_permission_confirmed} onChange={(v) => setEdit({ ...edit, d: { ...edit.d, usage_permission_confirmed: v } })} />
            <Toggle label="Show this model on the website (preview model)" checked={edit.d.is_default} onChange={(v) => setEdit({ ...edit, d: { ...edit.d, is_default: v } })} />
            <Toggle label="Active" checked={edit.d.is_active} onChange={(v) => setEdit({ ...edit, d: { ...edit.d, is_active: v } })} />
          </div>
        )}
      </Modal>

      <Modal open={!!pose} title={pose?.id ? 'Edit pose' : 'New pose'} onClose={() => setPose(null)} footer={<><Button onClick={() => setPose(null)}>Cancel</Button><Button tone="primary" busy={busy} onClick={async () => { if (pose && (await run(() => api.savePose(pose.d, pose.id), 'Pose saved'))) setPose(null); }}>Save</Button></>}>
        {pose && (
          <div className="grid gap-4">
            {pose.d.image_url ? <img src={asset(pose.d.image_url)} alt="" className="max-h-56 w-full rounded-xl bg-a-raised object-contain" /> : null}
            <Button onClick={() => setPicker(true)}>{pose.d.image_url ? 'Change photo' : 'Choose photo from media library'}</Button>
            {pose.d.image_url && (
              <p className="flex flex-wrap items-center gap-2 text-[12.5px] text-a-muted" data-testid="pose-face">
                {faceState === 'finding' ? 'Finding the face in this browser…'
                  : pose.d.face ? 'Face found: the website frames this photo around her face on every screen.'
                  : faceState === 'none' ? 'No face found. The photo will be centred; you can try again.'
                  : 'The face has not been found yet.'}
                {faceState !== 'finding' && <Button tone="ghost" onClick={() => void findFace(pose.d.image_url!)}>{pose.d.face ? 'Find again' : 'Find face'}</Button>}
              </p>
            )}
            <TextInput label="Short name (lowercase, dashes)" value={pose.d.slug} onChange={(e) => setPose({ ...pose, d: { ...pose.d, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') } })} />
            <TextInput label="Label" value={pose.d.label} onChange={(e) => setPose({ ...pose, d: { ...pose.d, label: e.target.value } })} />
            <Select label="What is in the photo?" value={pose.d.kind} hint={pose.d.kind === 'look' ? 'Photos already wearing jewellery are shown as looks only; nothing can be placed on them.' : 'A clean photo: no jewellery worn. Jewellery cut-outs can be placed on it.'} onChange={(e) => setPose({ ...pose, d: { ...pose.d, kind: e.target.value as ModelPose['kind'] } })}>
              <option value="clean">Clean: no jewellery worn</option>
              <option value="look">Already wearing jewellery</option>
            </Select>
          </div>
        )}
      </Modal>
      <MediaPicker open={picker} kind="model" onClose={() => setPicker(false)} onPick={(m) => { if (!pose) return; setPose({ ...pose, d: { ...pose.d, image_url: m.url, medium_url: m.url, thumb_url: m.url, width: m.width ?? pose.d.width, height: m.height ?? pose.d.height, face: null } }); void findFace(m.url); }} />
    </>
  );
}
