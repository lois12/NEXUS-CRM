import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Login from '../src/pages/Login';
import { isLoginTransitioning, setLoginTransitioning } from '../src/utils/loginTransition';

const mockLogin = vi.fn();
const mockLoginWithToken = vi.fn();
let lastGlitchOnComplete: (() => void) | null = null;

const mockQRUser = {
  id: 'u-qr',
  username: 'qr_user',
  email: 'qr@nexus.local',
  fullName: 'QR User',
  role: 'редактор',
  roles: ['редактор'],
};

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    login: mockLogin,
    loginWithToken: mockLoginWithToken,
  }),
}));

vi.mock('../src/components/ui/GlitchTransition', () => ({
  GlitchTransition: ({ active, onComplete }: { active: boolean; onComplete: () => void }) => {
    if (active) {
      lastGlitchOnComplete = onComplete;
    }
    return active ? <div data-testid="glitch-overlay">GLITCH_ACTIVE</div> : null;
  },
}));

vi.mock('../src/components/auth/QRLogin', () => ({
  default: ({ onLogin }: { onLogin: (token: string, user: unknown) => void }) => (
    <div data-testid="qr-login-mock">
      <button type="button" onClick={() => onLogin('qr-token-123', mockQRUser)}>
        Подтвердить QR вход
      </button>
    </div>
  ),
}));

function setMatchMedia({ reducedMotion = false, hoverFine = false } = {}) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches:
        query.includes('prefers-reduced-motion: reduce')
          ? reducedMotion
          : query.includes('hover: hover')
            ? hoverFine
            : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function renderLogin(initialEntry = '/login') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<div data-testid="page-root">DASHBOARD_ROOT</div>} />
        <Route path="/projects" element={<div data-testid="page-projects">PROJECTS_PAGE</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function useDeterministicTimers() {
  vi.useFakeTimers({
    toFake: [
      'setTimeout',
      'clearTimeout',
      'setInterval',
      'clearInterval',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'Date',
      'performance',
    ],
  });
}

function clickSubmitButton() {
  const btn = screen.getByRole('button', { name: /^(ВОЙТИ|АВТОВХОД…|ВХОД\.\.\.)$/ });
  fireEvent.click(btn);
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('loginTransition utility', () => {
  beforeEach(() => {
    setLoginTransitioning(false);
  });

  it('defaults to false and toggles via setLoginTransitioning', () => {
    expect(isLoginTransitioning()).toBe(false);
    setLoginTransitioning(true);
    expect(isLoginTransitioning()).toBe(true);
    setLoginTransitioning(false);
    expect(isLoginTransitioning()).toBe(false);
  });
});

describe('Login (capsule design)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lastGlitchOnComplete = null;
    sessionStorage.clear();
    localStorage.clear();
    setLoginTransitioning(false);
    setMatchMedia({ reducedMotion: false });
  });

  afterEach(() => {
    vi.useRealTimers();
    setLoginTransitioning(false);
    sessionStorage.clear();
  });

  it('renders NEXUS branding and idle capsule without exposing hidden form inputs', () => {
    renderLogin();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('NEXUS');
    expect(screen.getByText('CRM SYSTEM v2.0')).toBeInTheDocument();
    expect(screen.getByText('СИСТЕМА ГОТОВА · ЗАЩИЩЁННЫЙ КАНАЛ')).toBeInTheDocument();

    const capsule = screen.getByRole('button', { name: 'Открыть окно авторизации' });
    expect(capsule).toHaveAttribute('data-state', 'idle');
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();

    // Idle state must not mount focusable login inputs or premature auth status live region
    expect(screen.queryByLabelText('ЛОГИН')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('ПАРОЛЬ')).not.toBeInTheDocument();
    expect(screen.queryByText('Вход в систему…')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('expands idle capsule on click and collapses via button or Escape', () => {
    useDeterministicTimers();
    renderLogin();

    const capsule = screen.getByRole('button', { name: 'Открыть окно авторизации' });
    fireEvent.click(capsule);

    // Advance Genie rAF animation (~520ms) + focus timeout
    act(() => {
      vi.advanceTimersByTime(700);
    });

    expect(screen.getByRole('heading', { level: 2, name: 'Авторизация' })).toBeInTheDocument();
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();
    expect(screen.getByLabelText('ПАРОЛЬ')).toBeInTheDocument();
    expect(screen.getByLabelText('ЗАПОМНИТЬ МЕНЯ')).toBeChecked();
    expect(screen.getByRole('button', { name: 'ВОЙТИ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Войти через QR-код/i })).toBeInTheDocument();
    expect(screen.getByLabelText('ЛОГИН')).toHaveFocus();

    // Collapse via button
    fireEvent.click(screen.getByRole('button', { name: 'Свернуть окно входа' }));
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();
    expect(screen.queryByLabelText('ЛОГИН')).not.toBeInTheDocument();

    // Open via keyboard Enter on capsule
    fireEvent.keyDown(screen.getByRole('button', { name: 'Открыть окно авторизации' }), { key: 'Enter' });
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();

    // Collapse via clicking backdrop
    const backdrop = document.querySelector('.cap-backdrop');
    expect(backdrop).toBeTruthy();
    fireEvent.click(backdrop!);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();

    // Open via global Enter on document.body while idle
    fireEvent.keyDown(window, { key: 'Enter' });
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();

    // Collapse via Escape key
    fireEvent.keyDown(window, { key: 'Escape' });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();
  });

  it('animates vector SVG clipPath during Genie expansion', () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: false });
    renderLogin();

    const clipPathEl = document.querySelector('#nxCapGenieClip path');
    expect(clipPathEl).toBeTruthy();
    const initialD = clipPathEl?.getAttribute('d');
    expect(initialD).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));
    // Mid-animation frame mutates SVG path attribute
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(clipPathEl?.getAttribute('d')).not.toBe(initialD);

    // Completes into open state and restores clipPath cleanly
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(document.querySelector('.cap-shell')).toHaveAttribute('data-state', 'open');
    expect((document.querySelector('.cap-shell') as HTMLElement)?.style.clipPath).toBe('');
  });

  it('toggles password visibility, Caps Lock indicator, and rememberMe checkbox', () => {
    setMatchMedia({ reducedMotion: true });
    renderLogin();

    // Open immediately under prefers-reduced-motion
    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));

    const passInput = screen.getByLabelText('ПАРОЛЬ');
    expect(passInput).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: 'Показать пароль' }));
    expect(passInput).toHaveAttribute('type', 'text');

    fireEvent.click(screen.getByRole('button', { name: 'Скрыть пароль' }));
    expect(passInput).toHaveAttribute('type', 'password');

    // Caps Lock warning appears when modifier active and hides on blur
    const capsEvent = new KeyboardEvent('keydown', { key: 'A', bubbles: true, cancelable: true });
    Object.defineProperty(capsEvent, 'getModifierState', {
      value: (key: string) => key === 'CapsLock',
    });
    fireEvent(passInput, capsEvent);
    expect(screen.getByText('CAPS LOCK')).toHaveClass('show');
    fireEvent.blur(passInput);
    expect(screen.getByText('CAPS LOCK')).not.toHaveClass('show');

    // Remember me toggle
    const rememberCheckbox = screen.getByLabelText('ЗАПОМНИТЬ МЕНЯ');
    expect(rememberCheckbox).toBeChecked();
    fireEvent.click(rememberCheckbox);
    expect(rememberCheckbox).not.toBeChecked();
  });

  it('moves focus from login to password on smart Enter without submitting', () => {
    setMatchMedia({ reducedMotion: true });
    renderLogin();

    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));

    const loginInput = screen.getByLabelText('ЛОГИН');
    const passInput = screen.getByLabelText('ПАРОЛЬ');

    fireEvent.change(loginInput, { target: { value: 'Liberty' } });
    fireEvent.keyDown(loginInput, { key: 'Enter' });

    expect(passInput).toHaveFocus();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('validates empty login and password before calling login()', () => {
    setMatchMedia({ reducedMotion: true });
    renderLogin();

    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));

    // Empty submit
    fireEvent.click(screen.getByRole('button', { name: 'ВОЙТИ' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Введите логин');
    expect(mockLogin).not.toHaveBeenCalled();

    // Missing password
    fireEvent.change(screen.getByLabelText('ЛОГИН'), { target: { value: 'Liberty' } });
    fireEvent.click(screen.getByRole('button', { name: 'ВОЙТИ' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Введите пароль');
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('stays in open state, shows error alert and shakes password on failed login', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: true });
    mockLogin.mockRejectedValueOnce(new Error('Доступ запрещён'));

    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));

    fireEvent.change(screen.getByLabelText('ЛОГИН'), { target: { value: 'Liberty' } });
    fireEvent.change(screen.getByLabelText('ПАРОЛЬ'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByLabelText('ЗАПОМНИТЬ МЕНЯ')); // rememberMe -> false
    clickSubmitButton();

    await flushMicrotasks();

    expect(mockLogin).toHaveBeenCalledWith({ username: 'Liberty', password: 'wrong' }, false);
    expect(screen.getByRole('alert')).toHaveTextContent('Доступ запрещён');
    expect(document.querySelector('.cap-shell')).toHaveClass('cap-shake');
    expect(document.querySelector('.cap-shell')).toHaveAttribute('data-state', 'open');
    expect(isLoginTransitioning()).toBe(false);
    expect(screen.queryByTestId('glitch-overlay')).not.toBeInTheDocument();

    // Shake clears after 380ms
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(document.querySelector('.cap-shell')).not.toHaveClass('cap-shake');

    // Non-Error rejection uses fallback Russian error text and clears when user edits input
    mockLogin.mockRejectedValueOnce('boom');
    clickSubmitButton();
    await flushMicrotasks();
    expect(screen.getByRole('alert')).toHaveTextContent('Неверный логин или пароль');

    fireEvent.change(screen.getByLabelText('ПАРОЛЬ'), { target: { value: 'wrong2' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('plays 1.5s auth capsule spinner, triggers glitch transition, and navigates to safe returnTo', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: true });
    mockLogin.mockResolvedValueOnce(undefined);

    renderLogin('/login?returnTo=/projects');
    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));

    fireEvent.change(screen.getByLabelText('ЛОГИН'), { target: { value: 'Liberty' } });
    fireEvent.change(screen.getByLabelText('ПАРОЛЬ'), { target: { value: 'secret123' } });
    clickSubmitButton();

    await flushMicrotasks();

    expect(mockLogin).toHaveBeenCalledWith({ username: 'Liberty', password: 'secret123' }, true);
    expect(isLoginTransitioning()).toBe(true);
    expect(screen.getByText('Вход в систему…')).toBeInTheDocument();
    expect(document.querySelector('.cap-shell')).toHaveAttribute('data-state', 'auth');
    expect(screen.queryByTestId('glitch-overlay')).not.toBeInTheDocument();

    // At 1280ms switches to success check label
    act(() => {
      vi.advanceTimersByTime(1300);
    });
    expect(screen.getByText('Вход выполнен')).toBeInTheDocument();
    expect(screen.queryByTestId('glitch-overlay')).not.toBeInTheDocument();

    // At 1500ms activates GlitchTransition
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(screen.getByTestId('glitch-overlay')).toBeInTheDocument();
    expect(isLoginTransitioning()).toBe(true);

    // Completing glitch navigates to safeReturnTo and clears transition flag
    expect(lastGlitchOnComplete).toBeTypeOf('function');
    act(() => {
      lastGlitchOnComplete?.();
    });

    expect(isLoginTransitioning()).toBe(false);
    expect(screen.getByTestId('page-projects')).toHaveTextContent('PROJECTS_PAGE');
  });

  it('blocks open redirects in returnTo (e.g. //evil.com, /\\evil.com, https://evil.com) and sends user to /', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: true });
    mockLogin.mockResolvedValue(undefined);

    for (const badReturnTo of ['//evil.com', '/\\evil.com', 'https://evil.com']) {
      mockLogin.mockClear();
      const view = renderLogin(`/login?returnTo=${encodeURIComponent(badReturnTo)}`);
      fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));
      fireEvent.change(screen.getByLabelText('ЛОГИН'), { target: { value: 'Liberty' } });
      fireEvent.change(screen.getByLabelText('ПАРОЛЬ'), { target: { value: 'secret123' } });
      clickSubmitButton();

      await flushMicrotasks();
      act(() => {
        vi.advanceTimersByTime(2400);
      });

      expect(isLoginTransitioning()).toBe(false);
      expect(screen.getByTestId('page-root')).toHaveTextContent('DASHBOARD_ROOT');
      view.unmount();
    }
  });

  it('triggers automatic login after valid credentials are typed and cancels on edit', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: false });
    mockLogin.mockResolvedValueOnce(undefined);

    renderLogin('/login?returnTo=/projects');
    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));
    act(() => {
      vi.advanceTimersByTime(600);
    });

    const loginInput = screen.getByLabelText('ЛОГИН');
    const passInput = screen.getByLabelText('ПАРОЛЬ');

    // Too short password (<4) must NOT schedule auto-login
    fireEvent.change(loginInput, { target: { value: 'Liberty' } });
    fireEvent.change(passInput, { target: { value: '12' } });
    expect(screen.queryByText('АВТОВХОД…')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(mockLogin).not.toHaveBeenCalled();

    // Valid credentials (>=2 and >=4) schedule auto-login in 480ms
    fireEvent.change(passInput, { target: { value: '1234' } });
    expect(screen.getByText('АВТОВХОД…')).toBeInTheDocument();
    expect(screen.getByText('Данные введены — автоматический вход…')).toBeInTheDocument();

    // Typing another char before 480ms resets timer (does not fire prematurely)
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(mockLogin).not.toHaveBeenCalled();

    fireEvent.change(passInput, { target: { value: '12345' } });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(mockLogin).not.toHaveBeenCalled();

    // Completing the 480ms window auto-submits without clicking «ВОЙТИ»
    act(() => {
      vi.advanceTimersByTime(250);
    });
    await flushMicrotasks();

    expect(mockLogin).toHaveBeenCalledTimes(1);
    expect(mockLogin).toHaveBeenCalledWith({ username: 'Liberty', password: '12345' }, true);

    // Finish Genie collapse into auth capsule spinner
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.getByText('Вход в систему…')).toBeInTheDocument();
    expect(document.querySelector('.cap-shell')).toHaveAttribute('data-state', 'auth');
  });

  it('switches to QR login panel, handles QR token login, and can return to password mode', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: true });

    renderLogin('/login?returnTo=/projects');
    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));

    // Toggle QR panel on
    fireEvent.click(screen.getByRole('button', { name: /Войти через QR-код/i }));
    expect(screen.getByTestId('qr-login-mock')).toBeInTheDocument();
    expect(screen.queryByLabelText('ЛОГИН')).not.toBeInTheDocument();

    // Toggle back to password mode
    fireEvent.click(screen.getByRole('button', { name: /Войти с паролем/i }));
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();
    expect(screen.queryByTestId('qr-login-mock')).not.toBeInTheDocument();

    // Re-open QR panel and confirm QR login
    fireEvent.click(screen.getByRole('button', { name: /Войти через QR-код/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить QR вход' }));
    await flushMicrotasks();

    expect(mockLoginWithToken).toHaveBeenCalledWith('qr-token-123', mockQRUser);
    expect(isLoginTransitioning()).toBe(true);
    expect(screen.getByText('Вход в систему…')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1550);
    });
    expect(screen.getByTestId('glitch-overlay')).toBeInTheDocument();

    act(() => {
      lastGlitchOnComplete?.();
    });
    expect(isLoginTransitioning()).toBe(false);
    expect(screen.getByTestId('page-projects')).toBeInTheDocument();
  });

  it('reads and clears revoked-session logout reason from sessionStorage on mount', () => {
    sessionStorage.setItem('nexus_logout_reason', 'Сессия отозвана с другого устройства');
    renderLogin();

    expect(screen.getByRole('status')).toHaveTextContent('Сессия отозвана с другого устройства');
    expect(sessionStorage.getItem('nexus_logout_reason')).toBeNull();
  });

  it('works cleanly without animation frames when prefers-reduced-motion is enabled', () => {
    setMatchMedia({ reducedMotion: true });
    renderLogin();

    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));
    expect(document.querySelector('.cap-shell')).toHaveAttribute('data-state', 'open');
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.querySelector('.cap-shell')).toHaveAttribute('data-state', 'idle');
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();
  });

  it('clears loginTransition flag on unmount during auth capsule', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: true });
    mockLogin.mockResolvedValueOnce(undefined);

    const { unmount } = renderLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));
    fireEvent.change(screen.getByLabelText('ЛОГИН'), { target: { value: 'Liberty' } });
    fireEvent.change(screen.getByLabelText('ПАРОЛЬ'), { target: { value: 'secret' } });
    clickSubmitButton();
    await flushMicrotasks();

    expect(isLoginTransitioning()).toBe(true);
    unmount();
    expect(isLoginTransitioning()).toBe(false);
  });
});
