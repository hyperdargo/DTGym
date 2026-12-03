import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { SESSION_EXPIRED_MESSAGE } from '@gym/ui-core';
import { api } from './api';

export interface Me {
  id: string;
  name: string;
  email: string;
  role: string;
  gymId: string;
  aiSettings: AiSettings;
}

export interface AiSettings {
  aiEnabled: boolean;
  chatHistoryEnabled: boolean;
  consent: { useWorkoutData: boolean; useProfile: boolean; useTrainerNotes: boolean; useBodyStats?: boolean; acceptedNoticeAt: string | null };
  motivation: {
    frequency: 'off' | 'low' | 'normal' | 'high';
    personality: 'calm' | 'upbeat' | 'coach' | 'friendly';
    quietHours: { start: string; end: string } | null;
    notifications: Record<'morning' | 'preWorkout' | 'duringWorkout' | 'postWorkout' | 'inactivity', boolean>;
  };
}

interface SessionApi {
  me: Me | null;
  loading: boolean;
  login(email: string, password: string): Promise<void>;
  register(input: { name: string; email: string; password: string; acknowledgeNoRecovery: true }): Promise<void>;
  logout(): void;
  refresh(): Promise<void>;
  /** Set when the session ended on its own; the sign-in page shows it. */
  notice: string | null;
}

type SignIn = { token: string; refreshToken?: string; user: Me };

/** Must match the admin dashboard's createApi token key. */
export const ADMIN_TOKEN_KEY = 'gym.admin.session';

export const isStaffRole = (role: string | undefined): boolean => role === 'GYM_ADMIN' || role === 'SUPER_ADMIN' || role === 'TRAINER';

/** Opens the admin dashboard already signed in (staff only; same tab, its own session key). */
export function openAdminDashboard(): void {
  const token = api.token();
  if (token) {
    try { window.sessionStorage.setItem(ADMIN_TOKEN_KEY, token); } catch { /* the dashboard will ask to sign in */ }
  }
  window.location.assign('/admin/');
}

const Ctx = createContext<SessionApi | null>(null);
export const useSession = (): SessionApi => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside provider');
  return v;
};

export function SessionProvider({ children }: { readonly children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(Boolean(api.token()));
  const [notice, setNotice] = useState<string | null>(null);

  // Any call that finds the session gone (refresh refused) lands here: back to sign-in, kindly.
  useEffect(() => api.onExpired(() => {
    setMe(null);
    setNotice(SESSION_EXPIRED_MESSAGE);
  }), []);

  const refresh = async () => {
    try {
      setMe(await api.get<Me>('/api/me'));
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (api.token()) void refresh();
  }, []);

  const value: SessionApi = {
    me,
    loading,
    notice,
    async login(email, password) {
      const res = await api.post<SignIn>('/api/auth/login', { email, password, refresh: true });
      api.setSession(res);
      setNotice(null);
      setMe(res.user);
    },
    async register(input) {
      const res = await api.post<SignIn>('/api/auth/register', { ...input, refresh: true });
      api.setSession(res);
      setNotice(null);
      setMe(res.user);
    },
    logout() {
      void api.logout();
      setNotice(null);
      setMe(null);
    },
    refresh,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
