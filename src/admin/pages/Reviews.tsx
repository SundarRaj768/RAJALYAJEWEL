import { useState } from 'react';
import type { ReviewStatus } from '../../domain/reviews';
import { istDateTime } from '../../domain/orders';
import { Stars } from '../../components/Reviews';
import { useApi, useSession } from '../session';
import { Button, Empty, ErrorNote, PageHeader, TableSkeleton, TextInput, useLoad, useToast } from '../ui';

const TABS: { key: ReviewStatus; label: string }[] = [
  { key: 'pending', label: 'Waiting' },
  { key: 'published', label: 'Published' },
  { key: 'rejected', label: 'Not published' },
];

/** Reviews from verified buyers. Nothing appears on the website until it is published here. */
export default function Reviews() {
  const api = useApi();
  const { can } = useSession();
  const toast = useToast();
  const [tab, setTab] = useState<ReviewStatus>('pending');
  const list = useLoad(() => api.listReviews(tab), [tab]);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const canModerate = can('reviews.moderate');

  async function act(id: string, status: 'published' | 'rejected') {
    setBusy(id + status);
    try {
      await api.moderateReview(id, status, reason[id] ?? '');
      toast('ok', status === 'published' ? 'Review published' : 'Review kept off the website');
      list.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader title="Reviews" sub="Written only by customers whose order with the piece was delivered. Check each one before publishing; edit nothing in their words." />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={`min-h-10 rounded-full border px-4 text-[13px] ${tab === t.key ? 'border-a-accent bg-a-accent-soft text-a-accent' : 'border-a-border text-a-muted'}`}>{t.label}</button>
        ))}
      </div>
      {list.error ? <ErrorNote message={list.error} onRetry={list.reload} /> : !list.data ? <TableSkeleton /> : !list.data.length ? (
        <Empty title={tab === 'pending' ? 'Nothing waiting' : 'None here'}>{tab === 'pending' ? 'New reviews from customers will appear here.' : ' '}</Empty>
      ) : (
        <ul className="grid gap-3" data-testid="admin-reviews">
          {list.data.map((r) => (
            <li key={r.id} className="a-card p-4 text-[13.5px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{r.product_name}</span>
                <span className="text-[12px] text-a-muted">{istDateTime(r.created_at)} · order {r.order_number}</span>
              </div>
              <div className="mt-1"><Stars value={r.rating} size={14} /></div>
              {r.title && <p className="mt-2 font-medium">{r.title}</p>}
              <p className="mt-1 whitespace-pre-line">{r.body}</p>
              <p className="mt-1 text-[12px] text-a-muted">{r.author_name}{r.reject_reason ? ` · Not published: ${r.reject_reason}` : ''}</p>
              {canModerate && (
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  {r.status !== 'published' && <Button tone="primary" busy={busy === r.id + 'published'} onClick={() => act(r.id, 'published')}>Publish</Button>}
                  {r.status !== 'rejected' && (
                    <>
                      <div className="min-w-[200px] flex-1"><TextInput label="Reason (shown to the customer, optional)" maxLength={200} value={reason[r.id] ?? ''} onChange={(e) => setReason({ ...reason, [r.id]: e.target.value })} /></div>
                      <Button busy={busy === r.id + 'rejected'} onClick={() => act(r.id, 'rejected')}>Don’t publish</Button>
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
