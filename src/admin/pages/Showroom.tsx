import { TRYON } from '../../config/features';
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff } from 'lucide-react';
import type { ShowroomSettings } from '../../api';
import { useApi, useSession } from '../session';
import { Button, Card, ErrorNote, PageHeader, Skeleton, Toggle, useLoad, useToast } from '../ui';

export default function Showroom() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const cats = useLoad(() => api.listCategories(), []);
  const cur = useLoad(() => api.getShowroom(), []);
  const [s, setS] = useState<ShowroomSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const editable = can('settings.write');

  useEffect(() => {
    if (!cur.data || !cats.data) return;
    const known = cats.data.filter((c) => c.is_active).map((c) => c.slug);
    const order = [...cur.data.config.category_order.filter((x) => known.includes(x)), ...known.filter((x) => !cur.data!.config.category_order.includes(x))];
    setS({ ...cur.data, config: { ...cur.data.config, category_order: order } });
  }, [cur.data, cats.data]);

  if (cur.error || cats.error) return <ErrorNote message={cur.error ?? cats.error ?? ''} onRetry={() => { cur.reload(); cats.reload(); }} />;
  if (!s || !cats.data) return <Skeleton className="h-72" />;
  const name = (slug: string) => cats.data!.find((c) => c.slug === slug)?.name ?? slug;
  const move = (i: number, d: number) => {
    const o = [...s.config.category_order];
    [o[i], o[i + d]] = [o[i + d], o[i]];
    setS({ ...s, config: { ...s.config, category_order: o } });
  };
  const toggleHidden = (slug: string) => setS({ ...s, config: { ...s.config, hidden: s.config.hidden.includes(slug) ? s.config.hidden.filter((x) => x !== slug) : [...s.config.hidden, slug] } });

  async function publish() {
    if (!s) return;
    setBusy(true);
    try {
      await api.publishShowroom(s);
      toast('ok', 'Showroom published');
      cur.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Showroom" sub="Order and visibility of categories in the virtual showroom and studio, and the opening animation." actions={editable && <Button tone="primary" busy={busy} onClick={publish}>Publish</Button>} />
      {!editable && <p className="mb-4 rounded-2xl bg-a-accent-soft px-4 py-3 text-[13px]">Only the owner can publish showroom changes.</p>}
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <Card title="Categories">
          <p className="mb-3 text-[12.5px] text-a-muted">Categories without active products are skipped on the website automatically.</p>
          <ol className="divide-y divide-a-border" data-testid="showroom-order">
            {s.config.category_order.map((slug, i) => {
              const hidden = s.config.hidden.includes(slug);
              return (
                <li key={slug} className="flex items-center gap-2 py-2">
                  <span className="w-6 text-right text-[12px] tabular-nums text-a-muted">{i + 1}</span>
                  <span className={`flex-1 text-[13.5px] ${hidden ? 'text-a-muted line-through' : ''}`}>{name(slug)}</span>
                  <Button tone="ghost" disabled={!editable || i === 0} aria-label={`Move ${name(slug)} up`} onClick={() => move(i, -1)} icon={<ArrowUp size={15} />} />
                  <Button tone="ghost" disabled={!editable || i === s.config.category_order.length - 1} aria-label={`Move ${name(slug)} down`} onClick={() => move(i, 1)} icon={<ArrowDown size={15} />} />
                  <Button tone="ghost" disabled={!editable} aria-label={hidden ? `Show ${name(slug)}` : `Hide ${name(slug)}`} onClick={() => toggleHidden(slug)} icon={hidden ? <EyeOff size={15} /> : <Eye size={15} />} />
                </li>
              );
            })}
          </ol>
        </Card>
        <Card title="Opening animation">
          <div className="grid gap-4">
            {TRYON && <Toggle label="Play the door animation on a visitor's first visit" disabled={!editable} checked={s.intro_enabled} onChange={(v) => setS({ ...s, intro_enabled: v })} />}
            <p className="text-[12px] text-a-muted">Visitors who prefer reduced motion never see the animation.</p>
          </div>
        </Card>
      </div>
    </>
  );
}
