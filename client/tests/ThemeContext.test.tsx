import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { ThemeProvider, useTheme } from '../src/context/ThemeContext';

function ThemeProbe() {
  const { themeName, currentTheme, setTheme } = useTheme();
  return (
    <div>
      <div data-testid="theme-name">{themeName}</div>
      <div data-testid="theme-primary">{currentTheme.colors.primary}</div>
      <button type="button" onClick={() => setTheme('office-light')}>Switch Light</button>
    </div>
  );
}

describe('ThemeContext resilience & theme switching', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.removeAttribute('style');
  });

  it('falls back safely to cyber-green on corrupted or legacy nexus_theme in localStorage', () => {
    localStorage.setItem('nexus_theme', 'legacy-dark-broken');

    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('theme-name')).toHaveTextContent('cyber-green');
    expect(screen.getByTestId('theme-primary')).toHaveTextContent('#00ff88');
    expect(localStorage.getItem('nexus_theme')).toBe('cyber-green');
  });

  it('applies office-light class and persists theme switch to localStorage', () => {
    localStorage.setItem('nexus_theme', 'office-light');

    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByTestId('theme-name')).toHaveTextContent('office-light');
    expect(document.documentElement.classList.contains('theme-light')).toBe(true);

    act(() => {
      screen.getByRole('button', { name: 'Switch Light' }).click();
    });
    expect(localStorage.getItem('nexus_theme')).toBe('office-light');
  });
});
