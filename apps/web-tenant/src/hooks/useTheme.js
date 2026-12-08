import { useState, useEffect, useCallback } from 'react';

// Light es siempre el tema por defecto. Solo se usa dark si la persona lo
// eligió con el botón del panel; esa elección se guarda en este navegador.
// (La clave anterior, 'antologico-theme', se guardaba sola según el tema del
// sistema operativo, por eso se dejó de leer.)
const STORAGE_KEY = 'antologico-theme-v2';

function getInitialTheme() {
  try {
    if (localStorage.getItem(STORAGE_KEY) === 'dark') return 'dark';
  } catch {}
  return 'light';
}

export function useTheme() {
  const [theme, setThemeState] = useState(getInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('theme-transition');
    if (theme === 'dark') root.setAttribute('data-theme', 'dark');
    else root.removeAttribute('data-theme');
    const timer = setTimeout(() => root.classList.remove('theme-transition'), 350);
    return () => clearTimeout(timer);
  }, [theme]);

  const toggle = useCallback(() => {
    setThemeState(prev => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(STORAGE_KEY, next); } catch {}
      return next;
    });
  }, []);

  return { theme, toggle, isDark: theme === 'dark' };
}
