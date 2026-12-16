import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { ApiError, backendMode } from '../../api';
import { ROLE_LABEL } from '../../domain/rules';
import type { Role } from '../../domain/rules';
import { useApi, useSession } from '../session';
import { Badge, Button, Card, ErrorNote, Modal, PageHeader, Select, TableSkeleton, TextInput, useConfirm, useLoad, useToast } from '../ui';

const ROLES = Object.keys(ROLE_LABEL) as Role[];
const ROLE_HELP: Record<Role, string> = {
  owner: 'Everything, including users, settings, deleting and the audit log',
  product_manager: 'Create and edit products, prices, collections and purchase costs',
  inventory_manager: 'View the catalogue and record stock movements',
  viewer: 'Read-only access to the catalogue and stock',
};

export default function UsersPage() {
  const api = useApi();
  const { user: me } = useSession();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useLoad(() => api.listUsers(), []);
  const [invite, setInvite] = useState(false);
  const [form, setForm] = useState({ email: '', name: '', role: 'viewer' as Role });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function act(fn: () => Promise<void>, ok: string) {
    try {
      await fn();
      toast('ok', ok);
      list.reload();
    } catch (e) {
      toast('error', (e as Error).message);
    }
  }
  async function sendInvite() {
    setBusy(true);
    setErrors({});
    try {
      await api.inviteUser(form.email.trim(), form.name.trim(), form.role);
      toast('ok', backendMode === 'demo' ? `Account added. Demo password: Welcome#2026` : `Invitation sent to ${form.email}`);
      setInvite(false);
      list.reload();
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields);
      toast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Users & roles"
        sub="Only the owner can add staff. There is no public sign-up for the admin."
        actions={<Button tone="primary" icon={<UserPlus size={16} />} onClick={() => { setForm({ email: '', name: '', role: 'viewer' }); setErrors({}); setInvite(true); }}>Invite staff</Button>}
      />
      {list.error && <ErrorNote message={list.error} onRetry={list.reload} />}
      <div className="a-card overflow-hidden">
        {list.loading && !list.data ? <div className="p-4"><TableSkeleton rows={4} /></div> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-[13.5px]">
              <thead className="border-b border-a-border bg-a-raised text-[12px] text-a-muted"><tr><th className="px-4 py-3 font-medium">Person</th><th className="font-medium">Role</th><th className="font-medium">Status</th><th /></tr></thead>
              <tbody className="divide-y divide-a-border">
                {list.data?.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">{u.full_name || '—'}<span className="block text-[12px] text-a-muted">{u.email}{u.id === me?.id ? ' · you' : ''}</span></td>
                    <td>
                      <select className="a-input max-w-[210px]" aria-label={`Role for ${u.email}`} value={u.role ?? ''} onChange={async (e) => {
                        const role = e.target.value as Role;
                        if (u.id === me?.id && role !== 'owner' && !(await confirm({ title: 'Change your own role?', body: 'You will lose owner access straight away.', confirm: 'Change role', danger: true }))) return;
                        void act(() => api.setUserRole(u.id, role), 'Role updated');
                      }}>
                        {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      </select>
                    </td>
                    <td><Badge tone={u.is_active ? 'ok' : 'neutral'}>{u.is_active ? 'Active' : 'Disabled'}</Badge></td>
                    <td className="px-3 text-right">
                      {u.id !== me?.id && (
                        <Button tone={u.is_active ? 'danger' : 'secondary'} onClick={async () => {
                          if (u.is_active && !(await confirm({ title: `Disable ${u.email}?`, body: 'They will be signed out of the admin and cannot sign in until re-enabled.', confirm: 'Disable', danger: true }))) return;
                          void act(() => api.setUserActive(u.id, !u.is_active), u.is_active ? 'Account disabled' : 'Account enabled');
                        }}>{u.is_active ? 'Disable' : 'Enable'}</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <Card title="What each role can do" className="mt-6">
        <dl className="grid gap-3 md:grid-cols-2">
          {ROLES.map((r) => <div key={r} className="rounded-2xl bg-a-raised p-3"><dt className="text-[13.5px] font-medium">{ROLE_LABEL[r]}</dt><dd className="text-[12.5px] text-a-muted">{ROLE_HELP[r]}</dd></div>)}
        </dl>
      </Card>

      <Modal open={invite} title="Invite staff" onClose={() => setInvite(false)} footer={<><Button onClick={() => setInvite(false)}>Cancel</Button><Button tone="primary" busy={busy} onClick={sendInvite}>Send invitation</Button></>}>
        <div className="grid gap-4">
          <TextInput label="Email" type="email" value={form.email} error={errors.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <TextInput label="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Select label="Role" value={form.role} hint={ROLE_HELP[form.role]} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
          </Select>
          <p className="text-[12px] text-a-muted">{backendMode === 'demo' ? 'Demo mode: the account is created in this browser with the password Welcome#2026.' : 'They get an email to set their own password.'}</p>
        </div>
      </Modal>
    </>
  );
}
