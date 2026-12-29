import { createContext, useContext, useState, useEffect, useRef, useMemo, useCallback, ReactNode } from 'react';
import { User, LoginRequest } from '../types';
import { authApi } from '../services/api';
import { initPushNotifications } from '../services/push';
import { connectSocket, disconnectSocket } from '../services/socket';
import { clearPageCache } from '../utils/pageCache';

interface AuthContextType {
  user: User | null;
  setUser: (user: User | null) => void;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (data: LoginRequest, rememberMe?: boolean) => Promise<void>;
  loginWithToken: (token: string, user: User, rememberMe?: boolean) => void;
  logout: (opts?: { skipServer?: boolean }) => void;
  hasRole: (role: string | string[]) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(
    localStorage.getItem('nexus_token') || sessionStorage.getItem('nexus_token')
  );
  const [isLoading, setIsLoading] = useState(true);
  const skipGetMe = useRef(false);

  useEffect(() => {
    const initAuth = async () => {
      if (token) {
        // Skip getMe if user was just set by login()
        if (skipGetMe.current) {
          skipGetMe.current = false;
        } else {
          try {
            const response = await authApi.getMe();
            if (response.success && response.data) {
              setUser(response.data);
              initPushNotifications();
            } else {
              logout({ skipServer: true });
            }
          } catch (err: any) {
            const status = err?.response?.status;
            if (status === 401 || status === 403) {
              logout({ skipServer: true });
            }
          }
        }
      }
      setIsLoading(false);
    };

    initAuth();

    // Cross-tab sync: listen for storage changes
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'nexus_token') {
        if (!e.newValue) {
          // Logged out in another tab
          disconnectSocket();
          clearPageCache();
          setToken(null);
          setUser(null);
        } else if (e.newValue !== token) {
          // Logged in in another tab
          clearPageCache();
          setToken(e.newValue);
        }
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [token]);

  // Listen for global 401 unauthorized event from api interceptor
  useEffect(() => {
    const handleUnauthorized = () => {
      disconnectSocket();
      clearPageCache();
      setToken(null);
      setUser(null);
    };
    window.addEventListener('nexus:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('nexus:unauthorized', handleUnauthorized);
  }, []);

  // Immediate kick-out via Socket.IO if super_admin revokes this session + live role refresh
  useEffect(() => {
    if (!user?.id || !token) return;
    const socket = connectSocket(user.id);
    const handleRevoked = (payload?: { reason?: string }) => {
      try {
        sessionStorage.setItem(
          'nexus_logout_reason',
          payload?.reason || 'Ваша сессия завершена администратором',
        );
      } catch { /* ignore */ }
      disconnectSocket();
      clearPageCache();
      localStorage.removeItem('nexus_token');
      localStorage.removeItem('nexus_user');
      sessionStorage.removeItem('nexus_token');
      sessionStorage.removeItem('nexus_user');
      setToken(null);
      setUser(null);
    };
    const handleConnectError = (err: Error) => {
      if (err?.message && /session|сессия|revoked/i.test(err.message)) {
        handleRevoked({ reason: 'Ваша сессия завершена администратором' });
      }
    };
    const handleRolesUpdated = async () => {
      try {
        const res = await authApi.getMe();
        if (res.success && res.data) {
          setUser(res.data);
          try {
            const serialized = JSON.stringify(res.data);
            if (localStorage.getItem('nexus_token')) {
              localStorage.setItem('nexus_user', serialized);
            } else if (sessionStorage.getItem('nexus_token')) {
              sessionStorage.setItem('nexus_user', serialized);
            }
          } catch { /* ignore */ }
        }
      } catch { /* ignore */ }
    };
    socket.on('session:revoked', handleRevoked);
    socket.on('connect_error', handleConnectError);
    socket.on('user:roles-updated', handleRolesUpdated);
    return () => {
      socket.off('session:revoked', handleRevoked);
      socket.off('connect_error', handleConnectError);
      socket.off('user:roles-updated', handleRolesUpdated);
    };
  }, [user?.id, token]);

  const login = async (data: LoginRequest, rememberMe = true) => {
    const response = await authApi.login({ ...data, rememberMe });
    if (response.success && response.data) {
      clearPageCache();
      const { token: newToken, user: newUser } = response.data;
      const storage = rememberMe ? localStorage : sessionStorage;
      const otherStorage = rememberMe ? sessionStorage : localStorage;
      otherStorage.removeItem('nexus_token');
      otherStorage.removeItem('nexus_user');
      storage.setItem('nexus_token', newToken);
      storage.setItem('nexus_user', JSON.stringify(newUser));
      skipGetMe.current = true;
      setToken(newToken);
      setUser(newUser);
      initPushNotifications();
    } else {
      throw new Error(response.error || 'Ошибка авторизации');
    }
  };

  const loginWithToken = (newToken: string, newUser: User, rememberMe = true) => {
    clearPageCache();
    const storage = rememberMe ? localStorage : sessionStorage;
    const otherStorage = rememberMe ? sessionStorage : localStorage;
    otherStorage.removeItem('nexus_token');
    otherStorage.removeItem('nexus_user');
    storage.setItem('nexus_token', newToken);
    storage.setItem('nexus_user', JSON.stringify(newUser));
    skipGetMe.current = true;
    setToken(newToken);
    setUser(newUser);
    initPushNotifications();
  };

  const logout = (opts?: { skipServer?: boolean }) => {
    const skipServer = opts?.skipServer === true;
    try {
      if (!skipServer && token) {
        authApi.logout(token).catch(() => {});
      }
    } catch { /* ignore */ }
    disconnectSocket();
    clearPageCache();
    localStorage.removeItem('nexus_token');
    localStorage.removeItem('nexus_user');
    sessionStorage.removeItem('nexus_token');
    sessionStorage.removeItem('nexus_user');
    setToken(null);
    setUser(null);
  };

  const hasRole = useCallback((role: string | string[]): boolean => {
    if (!user) return false;
    const raw = user.roles?.length ? user.roles : [user.role];
    // expand legacy ↔ new role names
    const map: Record<string, string[]> = {
      редактор: ['информационный'],
      smm: ['информационный'],
      документовед: ['туризм'],
      мол: ['туризм'],
      информационный: ['редактор', 'smm'],
      туризм: ['документовед', 'мол'],
    };
    const userRoles = new Set<string>();
    for (const r of raw) {
      if (!r) continue;
      userRoles.add(r);
      for (const a of map[r] || []) userRoles.add(a);
    }
    const wanted = Array.isArray(role) ? role : [role];
    const expandedWanted = new Set<string>();
    for (const w of wanted) {
      expandedWanted.add(w);
      for (const a of map[w] || []) expandedWanted.add(a);
    }
    return [...expandedWanted].some((w) => userRoles.has(w));
  }, [user]);

  const value = useMemo(() => ({
    user,
    setUser,
    token,
    isLoading,
    isAuthenticated: !!user,
    login,
    loginWithToken,
    logout,
    hasRole,
  }), [user, token, isLoading, login, loginWithToken, logout, hasRole]);

  return (
    <AuthContext.Provider
      value={value}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
