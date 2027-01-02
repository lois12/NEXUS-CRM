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
    ],
  });
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function openLoginWindow(reducedMotion = true) {
  if (reducedMotion) {
    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));
  } else {
    fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));
    act(() => {
      vi.advanceTimersByTime(300);
    });
  }
}

function typeManually(input: HTMLInputElement, value: string) {
  // Simulate user clicking/focusing and typing a key before input change
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: value.slice(-1) || 'a' });
  fireEvent.change(input, { target: { value } });
}

function clickSubmitButton() {
  const btn = screen.getByRole('button', { name: /^(ВОЙТИ|АВТОВХОД…|ВХОД\.\.\.)$/ });
  fireEvent.click(btn);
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

  it('renders clean NEXUS branding and idle capsule without duplicate hints or hidden inputs', () => {
    renderLogin();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('NEXUS');
    expect(screen.getByText('CRM SYSTEM v2.0')).toBeInTheDocument();
    expect(screen.getByText('СИСТЕМА ГОТОВА')).toBeInTheDocument();

    const capsule = screen.getByRole('button', { name: 'Открыть окно авторизации' });
    expect(capsule).toHaveAttribute('data-state', 'idle');
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Открыть окно входа/i })).toBeInTheDocument();

    // No hidden form inputs, no duplicate verbose subtitle, no premature auth live region
    expect(screen.queryByLabelText('ЛОГИН')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('ПАРОЛЬ')).not.toBeInTheDocument();
    expect(screen.queryByText('Нажмите на капсулу (или Enter), чтобы открыть окно входа')).not.toBeInTheDocument();
    expect(screen.queryByText('Вход в систему…')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('expands capsule and collapses via visible Свернуть button, footer link, backdrop, or Escape', () => {
    useDeterministicTimers();
    renderLogin();

    // Open via capsule click
    openLoginWindow(false);
    expect(screen.getByRole('heading', { level: 2, name: 'Авторизация' })).toBeInTheDocument();
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();
    expect(screen.getByLabelText('ПАРОЛЬ')).toBeInTheDocument();
    expect(screen.getByLabelText('ЗАПОМНИТЬ МЕНЯ')).toBeChecked();
    expect(screen.getByRole('button', { name: 'ВОЙТИ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Войти через QR-код/i })).toBeInTheDocument();

    // No duplicate eyebrow or redundant hints inside open form
    expect(screen.queryByText('SECURE CONNECTION')).not.toBeInTheDocument();
    expect(screen.queryByText(/Можно не нажимать/i)).not.toBeInTheDocument();
    expect(screen.queryByText('готов')).not.toBeInTheDocument();

    // Collapse via visible Свернуть button in header
    const collapseBtn = screen.getByRole('button', { name: 'Свернуть окно входа' });
    expect(collapseBtn).toHaveTextContent('Свернуть');
    fireEvent.click(collapseBtn);
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();
    expect(screen.queryByLabelText('ЛОГИН')).not.toBeInTheDocument();

    // Open via footer hint button, collapse via footer «Свернуть в капсулу»
    fireEvent.click(screen.getByRole('button', { name: /Открыть окно входа/i }));
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Свернуть в капсулу/i }));
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();

    // Open via global Enter on document.body, collapse via backdrop click
    fireEvent.keyDown(window, { key: 'Enter' });
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();
    const backdrop = document.querySelector('.cap-backdrop');
    expect(backdrop).toBeTruthy();
    fireEvent.click(backdrop!);
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();

    // Open via Enter on capsule, collapse via Escape
    fireEvent.keyDown(screen.getByRole('button', { name: 'Открыть окно авторизации' }), { key: 'Enter' });
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();
  });

  it('prevents unsolicited browser password autofill on open and never auto-submits browser-filled inputs', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: true });
    mockLogin.mockResolvedValueOnce(undefined);

    renderLogin();
    openLoginWindow(true);

    const loginInput = screen.getByLabelText('ЛОГИН') as HTMLInputElement;
    const passInput = screen.getByLabelText('ПАРОЛЬ') as HTMLInputElement;

    // Fields open empty, with autoComplete=off and readOnly until user interacts
    expect(loginInput.value).toBe('');
    expect(passInput.value).toBe('');
    expect(loginInput).toHaveAttribute('autocomplete', 'off');
    expect(passInput).toHaveAttribute('autocomplete', 'off');
    expect(loginInput).toHaveAttribute('readonly');
    expect(passInput).toHaveAttribute('readonly');
    expect(loginInput).not.toHaveFocus();

    // Simulate browser / password manager programmatically filling both inputs without manual keystrokes
    act(() => vi.advanceTimersByTime(400));
    fireEvent.change(loginInput, { target: { value: 'saved_user' } });
    fireEvent.change(passInput, { target: { value: 'saved_pass' } });

    // Must NOT trigger auto-login automatically from programmatic autofill
    expect(screen.queryByText('Автовход…')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ВОЙТИ' })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000));
    expect(mockLogin).not.toHaveBeenCalled();

    // Clicking ВОЙТИ still submits the real DOM values cleanly
    clickSubmitButton();
    await flushMicrotasks();
    expect(mockLogin).toHaveBeenCalledWith({ username: 'saved_user', password: 'saved_pass' }, true);
  });

  it('unlocks readonly inputs on focus/click, toggles password visibility, Caps Lock, and rememberMe', () => {
    setMatchMedia({ reducedMotion: true });
    renderLogin();
    openLoginWindow(true);

    const loginInput = screen.getByLabelText('ЛОГИН') as HTMLInputElement;
    const passInput = screen.getByLabelText('ПАРОЛЬ') as HTMLInputElement;

    fireEvent.pointerDown(loginInput);
    fireEvent.focus(loginInput);
    expect(loginInput).not.toHaveAttribute('readonly');

    fireEvent.pointerDown(passInput);
    fireEvent.focus(passInput);
    expect(passInput).not.toHaveAttribute('readonly');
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
    openLoginWindow(true);

    const loginInput = screen.getByLabelText('ЛОГИН');
    const passInput = screen.getByLabelText('ПАРОЛЬ');

    typeManually(loginInput, 'Liberty');
    fireEvent.keyDown(loginInput, { key: 'Enter' });

    expect(passInput).toHaveFocus();
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('validates empty login and password with a single alert element', () => {
    setMatchMedia({ reducedMotion: true });
    renderLogin();
    openLoginWindow(true);

    // Empty submit
    clickSubmitButton();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Введите логин');
    expect(mockLogin).not.toHaveBeenCalled();

    // Missing password
    typeManually(screen.getByLabelText('ЛОГИН'), 'Liberty');
    clickSubmitButton();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Введите пароль');
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('stays in open state, shows single error alert and shakes password on failed login', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: true });
    mockLogin.mockRejectedValueOnce(new Error('Доступ запрещён'));

    renderLogin();
    openLoginWindow(true);
    act(() => vi.advanceTimersByTime(350));

    typeManually(screen.getByLabelText('ЛОГИН'), 'Liberty');
    typeManually(screen.getByLabelText('ПАРОЛЬ'), 'wrong');
    fireEvent.click(screen.getByLabelText('ЗАПОМНИТЬ МЕНЯ')); // rememberMe -> false
    clickSubmitButton();

    await flushMicrotasks();

    expect(mockLogin).toHaveBeenCalledWith({ username: 'Liberty', password: 'wrong' }, false);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Доступ запрещён');
    expect(document.querySelector('.cap-shell')).toHaveClass('cap-shake');
    expect(document.querySelector('.cap-shell')).toHaveAttribute('data-state', 'open');
    expect(isLoginTransitioning()).toBe(false);
    expect(screen.queryByTestId('glitch-overlay')).not.toBeInTheDocument();

    // Shake clears after 360ms
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(document.querySelector('.cap-shell')).not.toHaveClass('cap-shake');

    // Non-Error rejection uses fallback Russian error text and clears when user edits input
    mockLogin.mockRejectedValueOnce('boom');
    clickSubmitButton();
    await flushMicrotasks();
    expect(screen.getByRole('alert')).toHaveTextContent('Неверный логин или пароль');

    typeManually(screen.getByLabelText('ПАРОЛЬ'), 'wrong2');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('plays 1.5s auth capsule spinner, triggers glitch transition, and navigates to safe returnTo', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: false });
    mockLogin.mockResolvedValueOnce(undefined);

    renderLogin('/login?returnTo=/projects');
    openLoginWindow(false);
    act(() => vi.advanceTimersByTime(300));

    typeManually(screen.getByLabelText('ЛОГИН'), 'Liberty');
    typeManually(screen.getByLabelText('ПАРОЛЬ'), 'secret123');
    clickSubmitButton();

    await flushMicrotasks();

    expect(mockLogin).toHaveBeenCalledWith({ username: 'Liberty', password: 'secret123' }, true);
    expect(isLoginTransitioning()).toBe(true);
    expect(screen.getByText('Вход в систему…')).toBeInTheDocument();

    // Finish 280ms morph into auth state
    act(() => {
      vi.advanceTimersByTime(320);
    });
    expect(document.querySelector('.cap-shell')).toHaveAttribute('data-state', 'auth');
    expect(screen.queryByTestId('glitch-overlay')).not.toBeInTheDocument();

    // At 1280ms of spinner switches to success check label
    act(() => {
      vi.advanceTimersByTime(1280);
    });
    expect(screen.getByText('Вход выполнен')).toBeInTheDocument();
    expect(screen.queryByTestId('glitch-overlay')).not.toBeInTheDocument();

    // At 1500ms of spinner activates GlitchTransition
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(screen.getByTestId('glitch-overlay')).toBeInTheDocument();
    expect(isLoginTransitioning()).toBe(true);

    expect(lastGlitchOnComplete).toBeTypeOf('function');
    act(() => {
      lastGlitchOnComplete?.();
    });

    expect(isLoginTransitioning()).toBe(false);
    expect(screen.getByTestId('page-projects')).toHaveTextContent('PROJECTS_PAGE');
  });

  it('blocks open redirects in returnTo (//evil.com, /\\evil.com, https://evil.com) and sends user to /', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: true });
    mockLogin.mockResolvedValue(undefined);

    for (const badReturnTo of ['//evil.com', '/\\evil.com', 'https://evil.com']) {
      mockLogin.mockClear();
      const view = renderLogin(`/login?returnTo=${encodeURIComponent(badReturnTo)}`);
      openLoginWindow(true);
      act(() => vi.advanceTimersByTime(350));

      typeManually(screen.getByLabelText('ЛОГИН'), 'Liberty');
      typeManually(screen.getByLabelText('ПАРОЛЬ'), 'secret123');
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

  it('triggers automatic login on manual typing of valid credentials and cancels on further edit', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: false });
    mockLogin.mockResolvedValueOnce(undefined);

    renderLogin('/login?returnTo=/projects');
    openLoginWindow(false);
    // Move past 250ms anti-autofill grace window
    act(() => vi.advanceTimersByTime(350));

    const loginInput = screen.getByLabelText('ЛОГИН') as HTMLInputElement;
    const passInput = screen.getByLabelText('ПАРОЛЬ') as HTMLInputElement;

    // Too short password (<4) must NOT schedule auto-login
    typeManually(loginInput, 'Liberty');
    typeManually(passInput, '12');
    expect(screen.queryByText('АВТОВХОД…')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(mockLogin).not.toHaveBeenCalled();

    // Manual typing valid credentials (>=2 and >=4) schedules auto-login in 600ms
    typeManually(passInput, '1234');
    expect(screen.getByText('АВТОВХОД…')).toBeInTheDocument();
    expect(screen.getByText('Автовход…')).toBeInTheDocument();

    // Typing another char before 600ms resets timer
    act(() => vi.advanceTimersByTime(300));
    expect(mockLogin).not.toHaveBeenCalled();

    typeManually(passInput, '12345');
    act(() => vi.advanceTimersByTime(400));
    expect(mockLogin).not.toHaveBeenCalled();

    // Completing the 600ms window auto-submits without clicking «ВОЙТИ»
    act(() => {
      vi.advanceTimersByTime(250);
    });
    await flushMicrotasks();

    expect(mockLogin).toHaveBeenCalledTimes(1);
    expect(mockLogin).toHaveBeenCalledWith({ username: 'Liberty', password: '12345' }, true);
    expect(screen.getByText('Вход в систему…')).toBeInTheDocument();
  });

  it('switches to QR login panel, handles QR token login, and returns to password mode', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: true });

    renderLogin('/login?returnTo=/projects');
    openLoginWindow(true);

    fireEvent.click(screen.getByRole('button', { name: /Войти через QR-код/i }));
    expect(screen.getByTestId('qr-login-mock')).toBeInTheDocument();
    expect(screen.queryByLabelText('ЛОГИН')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Войти с паролем/i }));
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();
    expect(screen.queryByTestId('qr-login-mock')).not.toBeInTheDocument();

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

  it('works cleanly without animation delay when prefers-reduced-motion is enabled', () => {
    setMatchMedia({ reducedMotion: true });
    renderLogin();

    openLoginWindow(true);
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
    openLoginWindow(true);
    act(() => vi.advanceTimersByTime(350));

    typeManually(screen.getByLabelText('ЛОГИН'), 'Liberty');
    typeManually(screen.getByLabelText('ПАРОЛЬ'), 'secret');
    clickSubmitButton();
    await flushMicrotasks();

    expect(isLoginTransitioning()).toBe(true);
    unmount();
    expect(isLoginTransitioning()).toBe(false);
  });
});
