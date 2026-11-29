import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { DTGymLogo } from '@gym/ui-core';
import { useSession } from '../session';

const MIN = 10;

/** Open member signup. There is no password recovery, so the member must confirm they know that. */
export function SignupPage() {
  const { register } = useSession();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [ack, setAck] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const mismatch = confirm.length > 0 && confirm !== password;
  const ready = name.trim() && email && password.length >= MIN && confirm === password && ack;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await register({ name: name.trim(), email, password, acknowledgeNoRecovery: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the account');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="main" style={{ maxWidth: 420, margin: '8vh auto' }}>
      <Link to="/" aria-label="DTGym home" style={{ textDecoration: 'none', display: 'inline-block', marginBottom: 18 }}><DTGymLogo size={34} /></Link>
      <h1>Create your account</h1>
      <form className="card stack" onSubmit={submit}>
        <label>Name<input className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required /></label>
        <label>Email<input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Password<input className="input" type="password" autoComplete="new-password" minLength={MIN} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        <label>Confirm password<input className="input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required aria-invalid={mismatch} /></label>
        <span className="small muted">At least {MIN} characters.{mismatch ? ' The passwords don’t match.' : ''}</span>
        <div className="notice" role="note">
          <strong>Save your password somewhere safe.</strong> It can't be recovered: DTGym has no "forgot password" option and no reset email. If you lose it, only your gym admin can set a new one for you.
        </div>
        <label className="row" style={{ display: 'flex', alignItems: 'flex-start' }}>
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} required />
          <span>I understand my password can't be recovered and I've saved it.</span>
        </label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn primary" disabled={busy || !ready}>{busy ? 'Creating…' : 'Create account'}</button>
      </form>
      <p className="small muted" style={{ marginTop: 14 }}>Already have an account? <Link to="/login">Sign in</Link></p>
    </div>
  );
}
