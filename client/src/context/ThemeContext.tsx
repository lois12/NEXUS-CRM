import { createContext, useContext, useState, useEffect, useMemo, ReactNode, useCallback } from 'react';
import { ThemeName, Theme } from '../types';

const themes: Record<ThemeName, Theme> = {
  'cyber-green': {
    name: 'cyber-green',
    label: 'NETRUNNER',
    description: 'Матрица кода',
    colors: {
      primary: '#00ff88',
      secondary: '#00cc6a',
      accent: '#00ff88',
      glow: 'rgba(0, 255, 136, 0.3)',
      bg: '#0a0a0f',
      card: 'rgba(20, 20, 35, 0.8)',
      border: 'rgba(0, 255, 136, 0.2)',
    },
  },
  'cyber-pink': {
    name: 'cyber-pink',
    label: 'SYNTHWAVE',
    description: 'Неоновые мечты',
    colors: {
      primary: '#ff00ff',
      secondary: '#cc00cc',
      accent: '#ff66ff',
      glow: 'rgba(255, 0, 255, 0.3)',
      bg: '#0d0a12',
      card: 'rgba(25, 15, 35, 0.8)',
      border: 'rgba(255, 0, 255, 0.2)',
    },
  },
  'cyber-blue': {
    name: 'cyber-blue',
    label: 'ARASAKA',
    description: 'Корпоративный лёд',
    colors: {
      primary: '#00d4ff',
      secondary: '#00a8cc',
      accent: '#66e5ff',
      glow: 'rgba(0, 212, 255, 0.3)',
      bg: '#080a12',
      card: 'rgba(15, 20, 35, 0.8)',
      border: 'rgba(0, 212, 255, 0.2)',
    },
  },
  'cyber-purple': {
    name: 'cyber-purple',
    label: 'BIOTECH',
    description: 'Генетический код',
    colors: {
      primary: '#bf00ff',
      secondary: '#9900cc',
      accent: '#d966ff',
      glow: 'rgba(191, 0, 255, 0.3)',
      bg: '#0c0a14',
      card: 'rgba(22, 15, 38, 0.8)',
      border: 'rgba(191, 0, 255, 0.2)',
    },
  },
  'cyber-orange': {
    name: 'cyber-orange',
    label: 'WASTELAND',
    description: 'Постапокалипсис',
    colors: {
      primary: '#ff6600',
      secondary: '#cc5200',
      accent: '#ff8833',
      glow: 'rgba(255, 102, 0, 0.3)',
      bg: '#0f0a08',
      card: 'rgba(30, 20, 12, 0.8)',
      border: 'rgba(255, 102, 0, 0.2)',
    },
  },
  'office-light': {
    name: 'office-light',
    label: 'ОФИС',
    description: 'Светлая рабочая тема',
    colors: {
      primary: '#0f766e',
      secondary: '#115e59',
      accent: '#0d9488',
      glow: 'rgba(15, 118, 110, 0.18)',
      bg: '#f4f6f8',
      card: 'rgba(255, 255, 255, 0.92)',
      border: 'rgba(15, 118, 110, 0.18)',
    },
  },
};

interface ThemeContextType {
  currentTheme: Theme;
  themeName: ThemeName;
  setTheme: (name: ThemeName) => void;
  themes: Record<ThemeName, Theme>;
  isTransitioning: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeName, setThemeName] = useState<ThemeName>(() => {
    try {
      const saved = localStorage.getItem('nexus_theme');
      if (saved && saved in themes) return saved as ThemeName;
    } catch { /* ignore */ }
    return 'cyber-green';
  });
  const [isTransitioning, setIsTransitioning] = useState(false);

  useEffect(() => {
    const validName: ThemeName = themeName in themes ? themeName : 'cyber-green';
    const theme = themes[validName] || themes['cyber-green'];
    try { localStorage.setItem('nexus_theme', validName); } catch { /* ignore */ }

    // Apply theme CSS variables to root
    const root = document.documentElement;
    root.style.setProperty('--color-primary', theme.colors.primary);
    root.style.setProperty('--color-secondary', theme.colors.secondary);
    root.style.setProperty('--color-accent', theme.colors.accent);
    root.style.setProperty('--color-glow', theme.colors.glow);
    root.style.setProperty('--color-bg', theme.colors.bg);
    root.style.setProperty('--color-card', theme.colors.card);
    root.style.setProperty('--color-border', theme.colors.border);
    // Light / dark class for CSS overrides
    root.classList.toggle('theme-light', validName === 'office-light');
    root.classList.toggle('theme-dark', validName !== 'office-light');
  }, [themeName]);

  const setTheme = useCallback((name: ThemeName) => {
    if (!(name in themes) || name === themeName) return;
    
    setIsTransitioning(true);
    setThemeName(name);
    
    // Remove overlay after scanline completes
    setTimeout(() => setIsTransitioning(false), 600);
  }, [themeName]);

  const value = useMemo(() => ({
    currentTheme: themes[themeName] || themes['cyber-green'],
    themeName,
    setTheme,
    themes,
    isTransitioning,
  }), [themeName, setTheme, isTransitioning]);

  return (
    <ThemeContext.Provider
      value={value}
    >
      {/* Theme transition overlay */}
      {isTransitioning && (
        <div className="theme-transition-overlay" />
      )}
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
