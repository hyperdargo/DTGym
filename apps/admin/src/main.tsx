import { AccountSettings, DTGymLogo, SESSION_EXPIRED_MESSAGE } from '@gym/ui-core';
import { StrictMode, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { api, type Me } from './api';
import { AiManagementPage } from './pages/AiManagementPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ExerciseLibraryPage } from './pages/ExerciseLibraryPage';
import { MembersPage, TrainersPage } from './pages/PeoplePages';
import { NotBuiltPage } from './pages/NotBuiltPage';
import { OverviewPage } from './pages/OverviewPage';
import { SettingsPage } from './pages/SettingsPage';
import { VideoManagementPage } from './pages/VideoManagementPage';
import { WorkoutPlannerPage } from './pages/WorkoutPlannerPage';
import '@fontsource/anton/400.css';
import '@fontsource-variable/inter-tight';
import './styles.css';
import { openMemberApp } from './member-app';


const NAV_GROUPS: { label: string; items: [string, string, boolean?][] }[] = [
  { label: 'Gym', items: [['/', 'Overview'], ['/analytics', 'Analytics'], ['/settings', 'Settings']] },
  { label: 'People', items: [['/members', 'Members'], ['/trainers', 'Trainers']] },
  { label: 'Training', items: [['/planner', 'Workout planner'], ['/exercises', 'Exercise library'], ['/videos', 'Videos'], ['/ai', 'AI management']] },
  { label: 'Business', items: [['/memberships', 'Memberships', true], ['/payments', 'Payments', true], ['/attendance', 'Attendance', true]] },
  { label: 'You', items: [['/account', 'My account']] },
];

function Login({ onLogin, notice }: { onLogin: (me: Me) => void; notice?: string | null }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.post<{ token: string; refreshToken?: string; user: Me }>('/api/auth/login', { email, password, refresh: true });
      if (res.user.role === 'MEMBER') {
        void api.post('/api/auth/logout', { refreshToken: res.refreshToken }).catch(() => undefined);
        throw new Error('This dashboard is for gym staff.');
      }
      api.setSession(res);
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
        {notice && !error && <div className="notice" role="status">{notice}</div>}
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn primary">Sign in</button>
      </form>
    </div>
  );
}

function AdminApp() {
  const [me, setMe] = useState<Me | null>(null);
  const [checked, setChecked] = useState(!api.token());
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => api.onExpired(() => {
    setMe(null);
    setNotice(SESSION_EXPIRED_MESSAGE);
  }), []);
  useEffect(() => {
    if (!api.token()) return;
    api.get<Me>('/api/me').then(setMe).catch(() => setMe(null)).finally(() => setChecked(true));
  }, []);
  if (!checked) return <div className="main muted">Loading…</div>;
  if (!me) return <Login notice={notice} onLogin={(u) => { setNotice(null); setMe(u); }} />;
  return (
    <div className="shell">
      <nav className="side" aria-label="Admin">
        <div className="brand"><DTGymLogo size={24} /> <span style={{ opacity: 0.6, fontWeight: 600 }}>Admin</span></div>
        <button type="button" className="nav-admin" onClick={() => openMemberApp('/workouts')}>Train as me ↗</button>
        <div className="nav">
          {NAV_GROUPS.map((g) => (
            <div key={g.label} className="nav-group">
              <span className="nav-label">{g.label}</span>
              {g.items.map(([to, label, soon]) => (
                <NavLink key={to} to={to} end={to === '/'}>{label}{soon && <span className="soon">soon</span>}</NavLink>
              ))}
            </div>
          ))}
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
