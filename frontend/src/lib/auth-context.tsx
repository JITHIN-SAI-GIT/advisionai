import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { apiFetch, clearToken, getToken, setToken } from './api';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AuthUser {
  _id: string;
  name: string;
  email: string;
  createdAt: string;
}

interface AuthContextValue {
  currentUser: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

const AuthContext = createContext<AuthContextValue | null>(null);

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true); // true while hydrating from stored token

  // On mount — attempt to restore session from stored JWT
  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }

    apiFetch<{ user: AuthUser }>('/api/auth/me')
      .then(({ user }) => setCurrentUser(user))
      .catch(() => clearToken()) // token is invalid/expired
      .finally(() => setLoading(false));
  }, []);

  // ---------------------------------------------------------------------------
  // login
  // ---------------------------------------------------------------------------
  const login = useCallback(async (email: string, password: string) => {
    const { token, user } = await apiFetch<{ token: string; user: AuthUser }>(
      '/api/auth/login',
      { method: 'POST', body: { email, password } },
    );
    setToken(token);
    setCurrentUser(user);
  }, []);

  // ---------------------------------------------------------------------------
  // signup
  // ---------------------------------------------------------------------------
  const signup = useCallback(async (name: string, email: string, password: string) => {
    const { token, user } = await apiFetch<{ token: string; user: AuthUser }>(
      '/api/auth/signup',
      { method: 'POST', body: { name, email, password } },
    );
    setToken(token);
    setCurrentUser(user);
  }, []);

  // ---------------------------------------------------------------------------
  // logout
  // ---------------------------------------------------------------------------
  const logout = useCallback(() => {
    clearToken();
    setCurrentUser(null);
    // Fire-and-forget — server just returns 200, no session to invalidate
    apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  }, []);

  return (
    <AuthContext.Provider value={{ currentUser, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
