import { useEffect, useState } from 'react';
import type { ContentEntry } from '../../api';
import { useApi, useSession } from '../session';
import { Badge, Button, Card, ErrorNote, PageHeader, Skeleton, TextArea, TextInput, useLoad, useToast, when } from '../ui';

const HELP: Record<string, string> = {
  announcement: 'A short line shown at the bottom of the website, e.g. a holiday closing time. Leave empty to hide it.',
  'story.title': 'Heading of the Our Story section.',
  'story.body': 'Our Story text. Plain text; new lines are kept.',
  'contact.address': 'Shown in the footer.',
  'contact.phone': 'Shown in the footer.',
  'contact.email': 'Shown in the footer.',
  'contact.hours': 'Shown in the footer.',
  'contact.whatsapp': 'Digits with country code, e.g. 919876543210. Used by the WhatsApp button.',
};

function Entry({ e, onSaved }: { e: ContentEntry; onSaved: () => void }) {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const [body, setBody] = useState(e.body);
  const [busy, setBusy] = useState(false);
  useEffect(() => setBody(e.body), [e.body]);
  const long = e.key === 'story.body';
  const editable = can('catalogue.write');
  async function save(status: 'draft' | 'published') {
    setBusy(true);
    try {
      await api.saveContent(e.key, body.trim(), status);
      toast('ok', status === 'published' ? (body.trim() ? 'Published on the website' : 'Cleared: the website shows its default text') : 'Draft saved');
      onSaved();
    } catch (err) {
      toast('error', (err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const Field = long ? TextArea : TextInput;
  return (
    <div className="rounded-2xl border border-a-border p-4" data-testid={`content-${e.key}`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13.5px] font-medium">{e.title}</p>
        <span className="flex items-center gap-2 text-[11.5px] text-a-muted">
          <Badge tone={e.status === 'published' && e.body ? 'ok' : 'neutral'}>{e.status === 'published' && e.body ? 'Live' : 'Not live'}</Badge>
          {when(e.updated_at)}
        </span>
      </div>
      <Field label={e.title} hint={HELP[e.key]} value={body} disabled={!editable} maxLength={e.key === 'announcement' ? 200 : 20000} onChange={(ev: { target: { value: string } }) => setBody(ev.target.value)} />
      {editable && (
        <div className="mt-3 flex justify-end gap-2">
          <Button busy={busy} onClick={() => save('draft')}>Save draft</Button>
          <Button tone="primary" busy={busy} onClick={() => save('published')}>Publish</Button>
        </div>
      )}
    </div>
  );
}

export default function Content() {
  const api = useApi();
  const list = useLoad(() => api.listContent(), []);
  const groups: [string, (k: string) => boolean][] = [['Announcement', (k) => k === 'announcement'], ['Our Story', (k) => k.startsWith('story.')], ['Contact details', (k) => k.startsWith('contact.')]];
  return (
    <>
      <PageHeader title="Website content" sub="Plain text only: HTML and scripts are refused. Until an entry is published, the website keeps its current text. Do not publish policies or claims the business has not confirmed." />
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}
      {list.loading && !list.data ? <Skeleton className="h-72" /> : (
        <div className="space-y-4">
          {groups.map(([title, test]) => (
            <Card key={title} title={title}>
              <div className="grid gap-3">{list.data?.filter((e) => test(e.key)).map((e) => <Entry key={e.key} e={e} onSaved={list.reload} />)}</div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
