import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  apiFetch,
  configureRefreshHandler,
  setMemoryAccessToken,
} from '../../lib/api/client.ts';
import type { AuthUser } from '../../lib/api/types.ts';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  demoLogin: () => Promise<AuthUser>;
  signup: (fullName: string, email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const attemptCookieRefresh = useCallback(async (): Promise<string | null> => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'AUREA' },
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { accessToken: string; user: AuthUser };
      setMemoryAccessToken(data.accessToken);
      setUser(data.user);
      return data.accessToken;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    configureRefreshHandler(attemptCookieRefresh);
  }, [attemptCookieRefresh]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch('/api/auth/session', {
          credentials: 'include',
          headers: { 'X-Requested-With': 'AUREA' },
        });
        if (res.ok) {
          const data = (await res.json()) as { accessToken: string | null; user: AuthUser | null };
          if (active) {
            setMemoryAccessToken(data.accessToken);
            setUser(data.user);
          }
        } else if (active) {
          setUser(null);
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<AuthUser> => {
    const data = await apiFetch<{ accessToken: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      skipAuth: true,
      skipRefreshRetry: true,
      body: JSON.stringify({ email, password }),
    });
    setMemoryAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const demoLogin = useCallback(async (): Promise<AuthUser> => {
    const data = await apiFetch<{ accessToken: string; user: AuthUser }>('/api/auth/demo', {
      method: 'POST',
      skipAuth: true,
      skipRefreshRetry: true,
    });
    setMemoryAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const signup = useCallback(
    async (fullName: string, email: string, password: string): Promise<AuthUser> => {
      const data = await apiFetch<{ accessToken: string; user: AuthUser }>('/api/auth/signup', {
        method: 'POST',
        skipAuth: true,
        skipRefreshRetry: true,
        body: JSON.stringify({ fullName, email, password }),
      });
      setMemoryAccessToken(data.accessToken);
      setUser(data.user);
      return data.user;
    },
    [],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiFetch<void>('/api/auth/logout', { method: 'POST', skipAuth: true, skipRefreshRetry: true });
    } catch {
      // Ignore logout network failure
    }
    setMemoryAccessToken(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async (): Promise<void> => {
    try {
      const data = await apiFetch<{ user: AuthUser }>('/api/auth/me');
      setUser(data.user);
    } catch {
      // Leave current user untouched if transient failure
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, demoLogin, signup, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider.');
  return ctx;
}
