import { lazy, Suspense } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DTEmpireWatermark, DTGymLogo } from '@gym/ui-core';
import { CoachPage } from './pages/CoachPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExerciseDetailPage } from './pages/ExerciseDetailPage';
import { ExercisesPage } from './pages/ExercisesPage';
import { HealthPage } from './pages/HealthPage';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
import { ProfilePage } from './pages/ProfilePage';
import { WeightPage } from './pages/WeightPage';
import { FoodPage } from './pages/FoodPage';
import { ProgressPage } from './pages/ProgressPage';
import { WorkoutsPage } from './pages/WorkoutsPage';
import { isStaffRole, openAdminDashboard, useSession } from './session';

// The public landing page (three.js, GSAP) loads only for visitors who aren't signed in.
const LandingPage = lazy(() => import('./landing/LandingPage').then((m) => ({ default: m.LandingPage })));

const NAV = [
  ['/', 'Dashboard'],
  ['/workouts', 'Workouts'],
  ['/exercises', 'Exercise Library'],
  ['/progress', 'Progress'],
  ['/weight', 'Weight'],
  ['/food', 'Food'],
  ['/health', 'Health'],
  ['/coach', 'AI Coach'],
  ['/profile', 'Profile'],
] as const;

export function App() {
  const { me, loading } = useSession();
  const { pathname } = useLocation();
  if (loading) return <div className="main muted">Loading…</div>;
  if (!me) {
    return (
      <Routes>
        <Route path="/" element={<Suspense fallback={<div className="landing-boot" />}><LandingPage /></Suspense>} />
        <Route path="/login" element={<><LoginPage /><DTEmpireWatermark /></>} />
        <Route path="/signup" element={<><SignupPage /><DTEmpireWatermark /></>} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <div className="brand"><Link to="/" aria-label="DTGym home"><DTGymLogo size={26} /></Link></div>
        <div className="nav">
          {NAV.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `${isActive ? 'active' : ''} ${to === '/coach' ? 'coach' : ''}`}>
              {label}
            </NavLink>
          ))}
          {isStaffRole(me.role) && <button type="button" className="nav-admin" onClick={openAdminDashboard}>Admin dashboard ↗</button>}
        </div>
      </nav>
      <main className="main">
        <ErrorBoundary resetKey={pathname}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/workouts" element={<WorkoutsPage />} />
          <Route path="/exercises" element={<ExercisesPage />} />
          <Route path="/exercises/:id" element={<ExerciseDetailPage />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/weight" element={<WeightPage />} />
          <Route path="/food" element={<FoodPage />} />
          <Route path="/coach" element={<CoachPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/health" element={<HealthPage />} />
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="/signup" element={<Navigate to="/" replace />} />
          <Route path="/welcome" element={<Suspense fallback={<div className="landing-boot" />}><LandingPage /></Suspense>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </ErrorBoundary>
      </main>
      <DTEmpireWatermark className="watermark-app" />
    </div>
  );
}
