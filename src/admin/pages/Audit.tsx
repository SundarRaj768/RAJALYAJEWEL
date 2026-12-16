import { Fragment, useState } from 'react';
import { useApi } from '../session';
import { Empty, ErrorNote, PageHeader, Pagination, TableSkeleton, useLoad, when } from '../ui';

const PAGE = 25;
const FILTERS: [string, string][] = [['', 'All changes'], ['product.', 'Products'], ['inventory.', 'Stock'], ['user.', 'Users'], ['settings.', 'Settings'], ['product_categories.', 'Categories'], ['collections.', 'Collections']];
const HIDDEN = new Set(['updated_at', 'created_at', 'updated_by', 'created_by']);

/** Lists the fields that changed between two audit snapshots. */
function diff(oldV: unknown, newV: unknown): [string, string, string][] {
  const o = (oldV && typeof oldV === 'object' ? oldV : {}) as Record<string, unknown>;
  const n = (newV && typeof newV === 'object' ? newV : {}) as Record<string, unknown>;
  const fmt = (v: unknown) => (v == null ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  return [...new Set([...Object.keys(o), ...Object.keys(n)])]
    .filter((k) => !HIDDEN.has(k) && JSON.stringify(o[k]) !== JSON.stringify(n[k]))
    .map((k) => [k, fmt(o[k]), fmt(n[k])]);
}

export default function Audit() {
  const api = useApi();
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const list = useLoad(() => api.listAudit(page, PAGE, action ? { action } : undefined), [page, action]);

  return (
    <>
      <PageHeader title="Audit log" sub="Who changed what, and when. Entries cannot be edited or deleted. Passwords and tokens are never recorded." />
      <select className="a-input mb-4 max-w-[220px]" aria-label="Filter" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
        {FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}
      <div className="a-card overflow-hidden">
        {list.loading && !list.data ? <div className="p-4"><TableSkeleton /></div> : !list.data?.rows.length ? <div className="p-4"><Empty title="No entries" /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-[13px]">
              <thead className="border-b border-a-border bg-a-raised text-[12px] text-a-muted"><tr><th className="px-4 py-3 font-medium">When</th><th className="font-medium">Who</th><th className="font-medium">Action</th><th className="font-medium">Record</th><th /></tr></thead>
              <tbody className="divide-y divide-a-border">
                {list.data.rows.map((a) => {
                  const changes = diff(a.old_value, a.new_value);
                  const name = (a.new_value as { name?: string } | null)?.name ?? (a.old_value as { name?: string } | null)?.name;
                  return (
                    <Fragment key={a.id}>
                      <tr data-testid="audit-row">
                        <td className="px-4 py-2.5 whitespace-nowrap text-a-muted">{when(a.created_at)}</td>
                        <td>{a.actor_email ?? 'system'}</td>
                        <td><code className="rounded bg-a-raised px-1.5 py-0.5 text-[12px]">{a.action}</code></td>
                        <td className="max-w-[260px] truncate text-a-muted">{name ?? a.entity}</td>
                        <td className="px-3 text-right">{changes.length > 0 && <button type="button" className="text-[12.5px] text-a-accent" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)}>{open === a.id ? 'Hide' : `${changes.length} change${changes.length > 1 ? 's' : ''}`}</button>}</td>
                      </tr>
                      {open === a.id && (
                        <tr><td colSpan={5} className="bg-a-raised/60 px-4 py-3">
                          <table className="w-full text-[12.5px]"><tbody>
                            {changes.map(([k, o, n]) => <tr key={k}><td className="w-48 py-1 pr-3 text-a-muted">{k}</td><td className="py-1 pr-3 break-all text-a-danger/80 line-through">{o.slice(0, 200)}</td><td className="py-1 break-all text-a-ok">{n.slice(0, 200)}</td></tr>)}
                          </tbody></table>
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="border-t border-a-border px-4 pb-3"><Pagination page={page} pageSize={PAGE} total={list.data?.total ?? 0} onPage={setPage} /></div>
      </div>
    </>
  );
}
