'use client';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';

type Theme = 'light' | 'dark';

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem('theme') as Theme | null;
    const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
    const initial: Theme = saved === 'light' || saved === 'dark' ? saved : prefersLight ? 'light' : 'dark';
    document.documentElement.dataset.theme = initial;
    setTheme(initial);
  }, []);

  function toggle() {
    const next: Theme = theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('theme', next);
    setTheme(next);
  }

  return (
    <button type="button" className="sec" onClick={toggle} title="Cambiar tema claro/oscuro" aria-label="Cambiar tema claro/oscuro">
      {theme === 'light' ? <><Icon name="moon" /> Oscuro</> : <><Icon name="sun" /> Claro</>}
    </button>
  );
}
