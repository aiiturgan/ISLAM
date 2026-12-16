import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { get, post, patch } from './api';
import { useTheme } from './theme';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const { setPref } = useTheme();

  const apply = useCallback((u) => { setUser(u); if (u?.theme_pref && !localStorage.getItem('huda-theme')) setPref(u.theme_pref); }, [setPref]);
  useEffect(() => { get('/me').then((r) => apply(r.user)).catch(() => setUser(null)).finally(() => setLoading(false)); }, []); // eslint-disable-line

  // Если включена 2FA, сервер НЕ создаёт сессию до ввода кода: login возвращает { mfa: true }.
  const login = async (email, password) => { const r = await post('/auth/login', { email, password }); if (r.mfa_required) return { mfa: true }; apply(r.user); return { user: r.user }; };
  const verify2fa = async (code) => { const r = await post('/auth/2fa/verify', { code }); apply(r.user); return r.user; };
  const refresh = async () => { const r = await get('/me'); setUser(r.user); return r.user; };
  const register = async (display_name, email, password) => { const r = await post('/auth/register', { display_name, email, password }); if (!r.verification_required) apply(r.user); return r; };
  const logout = async () => { await post('/auth/logout'); setUser(null); };
  const update = async (fields) => { const r = await patch('/me', fields); setUser(r.user); return r.user; };

  return <AuthCtx.Provider value={{ user, setUser, loading, login, verify2fa, refresh, register, logout, update }}>{children}</AuthCtx.Provider>;
}
