// Shared "My account" card for the member site and the admin dashboard: change name, email and
// password. Email and password changes require the current password.
import { useState, type FormEvent } from 'react';
import type { Api } from './api';

export interface AccountUser { readonly name: string; readonly email: string }

function useAction() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    setMsg(null);
    try {
      setMsg({ ok: true, text: await fn() });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Something went wrong.' });
    } finally {
      setBusy(false);
    }
  };
  return { msg, busy, run };
}

const Status = ({ msg }: { readonly msg: { ok: boolean; text: string } | null }) =>
  msg ? <p className={msg.ok ? 'small' : 'error small'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p> : null;

export function AccountSettings({ api, user, onChanged }: { readonly api: Api; readonly user: AccountUser; readonly onChanged: () => void }) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [emailPw, setEmailPw] = useState('');
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const nameAct = useAction();
  const emailAct = useAction();
  const pwAct = useAction();

  const saveName = (e: FormEvent) => {
    e.preventDefault();
    void nameAct.run(async () => { await api.patch('/api/me', { name }); onChanged(); return 'Name updated.'; });
  };
  const saveEmail = (e: FormEvent) => {
    e.preventDefault();
    void emailAct.run(async () => { await api.post('/api/me/email', { email, currentPassword: emailPw }); setEmailPw(''); onChanged(); return 'Email updated. Use it next time you sign in.'; });
  };
  const savePassword = (e: FormEvent) => {
    e.preventDefault();
    if (newPw !== confirmPw) { void pwAct.run(async () => { throw new Error('The new passwords don’t match.'); }); return; }
    void pwAct.run(async () => {
      // Other devices are signed out; this tab gets a fresh session back.
      const res = await api.post<{ token?: string; refreshToken?: string }>('/api/me/password', { currentPassword: currentPw, newPassword: newPw, refresh: true });
      if (res.token) api.setSession({ token: res.token, refreshToken: res.refreshToken });
      setCurrentPw(''); setNewPw(''); setConfirmPw('');
      return 'Password changed. Save it somewhere safe — it can’t be recovered.';
    });
  };

  return (
    <section className="card stack">
      <h2>My account</h2>
      <form className="stack" onSubmit={saveName}>
        <label>Name<input className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} required /></label>
        <div><button className="btn" disabled={nameAct.busy || !name.trim() || name.trim() === user.name}>Save name</button></div>
        <Status msg={nameAct.msg} />
      </form>
      <form className="stack" onSubmit={saveEmail}>
        <label>Email<input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Current password<input className="input" type="password" autoComplete="current-password" value={emailPw} onChange={(e) => setEmailPw(e.target.value)} required /></label>
        <div><button className="btn" disabled={emailAct.busy || !emailPw || email.trim().toLowerCase() === user.email}>Change email</button></div>
        <Status msg={emailAct.msg} />
      </form>
      <form className="stack" onSubmit={savePassword}>
        <label>Current password<input className="input" type="password" autoComplete="current-password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} required /></label>
        <label>New password (10+ characters)<input className="input" type="password" autoComplete="new-password" minLength={10} value={newPw} onChange={(e) => setNewPw(e.target.value)} required /></label>
        <label>Confirm new password<input className="input" type="password" autoComplete="new-password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} required /></label>
        <div><button className="btn" disabled={pwAct.busy || newPw.length < 10 || !currentPw}>Change password</button></div>
        <p className="small muted">Passwords can’t be recovered, so save the new one before you leave this page.</p>
        <Status msg={pwAct.msg} />
      </form>
    </section>
  );
}
