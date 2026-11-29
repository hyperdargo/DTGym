import { AccountSettings, DTGymLogo } from '@gym/ui-core';
import { StrictMode, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { api, type Me } from './api';
import { AiManagementPage } from './pages/AiManagementPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ExerciseLibraryPage } from './pages/ExerciseLibraryPage';
import { MembersPage, TrainersPage } from './pages/PeoplePages';
import { MusicLibraryPage } from './pages/MusicLibraryPage';
import { NotBuiltPage } from './pages/NotBuiltPage';
import { OverviewPage } from './pages/OverviewPage';
import { SettingsPage } from './pages/SettingsPage';
import { VideoManagementPage } from './pages/VideoManagementPage';
import { WorkoutPlannerPage } from './pages/WorkoutPlannerPage';
import './styles.css';


const NAV: [string, string][] = [
  ['/', 'Overview'], ['/members', 'Members'], ['/trainers', 'Trainers'], ['/planner', 'Workout Planner'],
  ['/exercises', 'Exercise Library'], ['/videos', 'Video Management'], ['/music', 'Music Library'], ['/ai', 'AI Management'],
  ['/memberships', 'Memberships'], ['/payments', 'Payments'], ['/attendance', 'Attendance'], ['/analytics', 'Analytics'], ['/settings', 'Settings'], ['/account', 'My account'],
];

/** Opens the main site signed in as the same person, so staff can log their own workouts. */
function openMemberApp(): void {
  const token = api.token();
  if (token) {
    try { window.sessionStorage.setItem('gym.session', token); } catch { /* the site will ask to sign in */ }
  }
  window.location.assign('/');
}

function Login({ onLogin }: { onLogin: (me: Me) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post<{ token: string; user: Me }>('/api/auth/login', { email, password });
      if (res.user.role === 'MEMBER') throw new Error('This dashboard is for gym staff.');
      api.setToken(res.token);
      onLogin(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    }
  };
  return (
    <div className="main" style={{ maxWidth: 380, margin: '10vh auto' }}>
      <h1>Admin sign in</h1>
      <form className="card stack" onSubmit={submit}>
        <label>Email<input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Password<input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn primary">Sign in</button>
      </form>
    </div>
  );
}

function AdminApp() {
  const [me, setMe] = useState<Me | null>(null);
  const [checked, setChecked] = useState(!api.token());
  useEffect(() => {
    if (!api.token()) return;
    api.get<Me>('/api/me').then(setMe).catch(() => setMe(null)).finally(() => setChecked(true));
  }, []);
  if (!checked) return <div className="main muted">Loading…</div>;
  if (!me) return <Login onLogin={setMe} />;
  return (
    <div className="shell">
      <nav className="side" aria-label="Admin">
        <div className="brand"><DTGymLogo size={24} /> <span style={{ opacity: 0.6, fontWeight: 600 }}>Admin</span></div>
        <div className="nav">
          {NAV.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'}>{label}</NavLink>)}
          <button type="button" className="nav-admin" onClick={openMemberApp}>Train (member app) ↗</button>
        </div>
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/members" element={<MembersPage />} />
          <Route path="/trainers" element={<TrainersPage />} />
          <Route path="/planner" element={<WorkoutPlannerPage />} />
          <Route path="/exercises" element={<ExerciseLibraryPage />} />
          <Route path="/videos" element={<VideoManagementPage />} />
          <Route path="/music" element={<MusicLibraryPage />} />
          <Route path="/ai" element={<AiManagementPage role={me.role} />} />
          <Route path="/memberships" element={<NotBuiltPage title="Memberships" />} />
          <Route path="/payments" element={<NotBuiltPage title="Payments" />} />
          <Route path="/attendance" element={<NotBuiltPage title="Attendance" />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/settings" element={<SettingsPage gymId={me.gymId} />} />
          <Route path="/account" element={<><h1>My account</h1><AccountSettings api={api} user={me} onChanged={() => void api.get<Me>('/api/me').then(setMe)} /></>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<StrictMode><BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}><AdminApp /></BrowserRouter></StrictMode>);
