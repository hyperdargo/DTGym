import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { BRAND, DTGymLogo } from '@gym/ui-core';
import { useSession } from '../session';

export function LoginPage() {
  const { login, notice } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="main" style={{ maxWidth: 380, margin: '10vh auto' }}>
      <Link to="/" aria-label="DTGym home" style={{ textDecoration: 'none', display: 'inline-block', marginBottom: 18 }}><DTGymLogo size={34} /></Link>
      <h1>Sign in</h1>
      {notice && !error && <div className="notice" role="status" style={{ marginBottom: 12 }}>{notice}</div>}
      <form className="card stack" onSubmit={submit}>
        <label>Email<input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Password<input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="notice small" style={{ marginTop: 14 }} role="note">
        <strong>Passwords can't be recovered.</strong> DTGym has no "forgot password" option. If you lose yours, ask your gym admin to set a new one.
      </p>
      <p className="small muted">
        No account yet? <Link to="/signup">Create one</Link>. Questions? Reach us on the <a href={BRAND.discordUrl} target="_blank" rel="noopener noreferrer">DTEmpire Discord</a>.
      </p>
      <p className="small"><Link to="/">← Back to DTGym</Link></p>
    </div>
  );
}
