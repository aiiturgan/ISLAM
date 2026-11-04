import { createContext, useContext, useEffect, useState, useCallback } from 'react';

const KEY = 'huda-theme';
const mq = () => window.matchMedia('(prefers-color-scheme: dark)');
const ThemeCtx = createContext(null);
export const useTheme = () => useContext(ThemeCtx);

/** pref: 'system' | 'light' | 'dark'. Ручной выбор хранится в localStorage; «system» следит за настройкой устройства. */
export function ThemeProvider({ children }) {
  const [pref, setPrefState] = useState(() => localStorage.getItem(KEY) || 'system');
  const [systemDark, setSystemDark] = useState(() => mq().matches);
  useEffect(() => { const m = mq(); const f = (e) => setSystemDark(e.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  const theme = pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const setPref = useCallback((p) => { localStorage.setItem(KEY, p); setPrefState(p); }, []);
  return <ThemeCtx.Provider value={{ pref, theme, setPref }}>{children}</ThemeCtx.Provider>;
}

/** Фаза суток по местному времени: рассвет / день / закат / ночь. Не влияет на выбранную тему. */
export function dayPhase(d = new Date()) {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 4.5 && h < 8) return 'dawn';
  if (h >= 8 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'sunset';
  return 'night';
}
export const PHASE_LABEL = { dawn: 'Рассвет', day: 'День', sunset: 'Закат', night: 'Ночь' };
export function usePhase() {
  const [p, setP] = useState(dayPhase());
  useEffect(() => { const t = setInterval(() => setP(dayPhase()), 60_000); return () => clearInterval(t); }, []);
  return p;
}
