import { useState } from 'react';
import type { FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { backendMode } from '../api';
import { DEMO_ACCOUNTS } from '../api/demo';
import { ROLE_LABEL } from '../domain/rules';
import { useSession } from './session';
import { Button, TextInput } from './ui';

export function Login() {
  const { api } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [notice, setNotice] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!api) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (resetMode) {
        await api.requestPasswordReset(email.trim());
        setNotice('If that email belongs to a staff account, a reset link is on its way.');
      } else {
        await api.signIn(email.trim(), password);
      }
    } catch (err) {
      setError((err as Error).message || 'Could not sign in');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-svh place-items-center px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-6 text-center">
          <p className="text-[11px] tracking-[0.3em] text-a-accent uppercase">Aurum &amp; Ivory</p>
          <h1 className="mt-2 font-serif text-[38px] leading-tight">Store admin</h1>
          <p className="mt-1 text-[13.5px] text-a-muted">Staff sign-in. Accounts are created by the owner; there is no public sign-up.</p>
        </div>
        <form onSubmit={submit} className="a-card space-y-4 p-6" noValidate>
          <TextInput label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          {!resetMode && <TextInput label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}
          {error && <p role="alert" className="text-[13px] text-a-danger">{error}</p>}
          {notice && <p role="status" className="text-[13px] text-a-ok">{notice}</p>}
          <Button tone="primary" type="submit" busy={busy} className="w-full">{resetMode ? 'Send reset link' : 'Sign in'}</Button>
          <button type="button" className="w-full text-center text-[12.5px] text-a-muted underline-offset-4 hover:underline" onClick={() => { setResetMode(!resetMode); setError(''); setNotice(''); }}>
            {resetMode ? 'Back to sign in' : 'Forgot password?'}
          </button>
        </form>

        {backendMode === 'demo' && (
          <div className="a-card mt-4 p-5">
            <p className="flex items-center gap-2 text-[13px] font-medium"><KeyRound size={15} className="text-a-accent" aria-hidden="true" /> Demo mode — try each role</p>
            <p className="mt-1 text-[12px] text-a-muted">Data is kept in this browser only. Connect Supabase to use real accounts.</p>
            <ul className="mt-3 grid gap-2">
              {DEMO_ACCOUNTS.map((a) => (
                <li key={a.email}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between rounded-xl border border-a-border px-3 py-2 text-left text-[12.5px] hover:border-a-accent"
                    onClick={() => { setEmail(a.email); setPassword(a.password); setResetMode(false); }}
                  >
                    <span><b className="font-medium">{ROLE_LABEL[a.role]}</b><span className="block text-a-muted">{a.email}</span></span>
                    <code className="text-a-muted">{a.password}</code>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-5 text-center text-[12.5px]"><a href="#/" className="text-a-muted underline-offset-4 hover:underline">← Back to the website</a></p>
      </div>
    </div>
  );
}

/** Shown after a password-reset link signs the person in. */
export function SetPassword({ onDone }: { onDone: () => void }) {
  const { api } = useSession();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pw.length < 10) return setError('Use at least 10 characters');
    if (pw !== pw2) return setError('The two passwords do not match');
    setBusy(true);
    setError('');
    try {
      await api!.updatePassword(pw);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid min-h-svh place-items-center px-4">
      <form onSubmit={submit} className="a-card w-full max-w-[420px] space-y-4 p-6" noValidate>
        <h1 className="font-serif text-[30px]">Set a new password</h1>
        <TextInput label="New password" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} hint="At least 10 characters" />
        <TextInput label="Repeat new password" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {error && <p role="alert" className="text-[13px] text-a-danger">{error}</p>}
        <Button tone="primary" type="submit" busy={busy} className="w-full">Save password</Button>
      </form>
    </div>
  );
}
