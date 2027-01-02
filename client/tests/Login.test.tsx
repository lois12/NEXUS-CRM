import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Login from '../src/pages/Login';
import { isLoginTransitioning, setLoginTransitioning } from '../src/utils/loginTransition';

const mockLogin = vi.fn();
const mockLoginWithToken = vi.fn();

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

function openLoginWindow() {
  fireEvent.click(screen.getByRole('button', { name: 'Открыть окно авторизации' }));
}

function typeManually(input: HTMLInputElement, value: string) {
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

    expect(screen.queryByLabelText('ЛОГИН')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('ПАРОЛЬ')).not.toBeInTheDocument();
    expect(screen.queryByText('Нажмите на капсулу (или Enter), чтобы открыть окно входа')).not.toBeInTheDocument();
    expect(screen.queryByText('Вход в систему…')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('expands capsule instantly and collapses via Свернуть button, footer link, backdrop, or Escape', () => {
    useDeterministicTimers();
    renderLogin();

    // Open via capsule click — immediate crisp render
    openLoginWindow();
    expect(screen.getByRole('heading', { level: 2, name: 'Авторизация' })).toBeInTheDocument();
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();
    expect(screen.getByLabelText('ПАРОЛЬ')).toBeInTheDocument();
    expect(screen.getByLabelText('ЗАПОМНИТЬ МЕНЯ')).toBeChecked();
    expect(screen.getByRole('button', { name: 'ВОЙТИ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Войти через QR-код/i })).toBeInTheDocument();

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
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Свернуть в капсулу/i }));
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();

    // Open via global Enter on document.body, collapse via backdrop click
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();
    const backdrop = document.querySelector('.cap-backdrop');
    expect(backdrop).toBeTruthy();
    fireEvent.click(backdrop!);
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();

    // Open via Enter on capsule, collapse via Escape
    fireEvent.keyDown(screen.getByRole('button', { name: 'Открыть окно авторизации' }), { key: 'Enter' });
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();
  });

  it('prevents unsolicited browser password autofill on open and never auto-submits browser-filled inputs', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: true });
    mockLogin.mockResolvedValueOnce(undefined);

    renderLogin();
    openLoginWindow();

    const loginInput = screen.getByLabelText('ЛОГИН') as HTMLInputElement;
    const passInput = screen.getByLabelText('ПАРОЛЬ') as HTMLInputElement;

    expect(loginInput.value).toBe('');
    expect(passInput.value).toBe('');
    expect(loginInput).toHaveAttribute('autocomplete', 'off');
    expect(passInput).toHaveAttribute('autocomplete', 'off');
    expect(loginInput).toHaveAttribute('readonly');
    expect(passInput).toHaveAttribute('readonly');
    expect(loginInput).not.toHaveFocus();

    // Simulate browser / password manager programmatically filling both inputs without manual keystrokes
    act(() => vi.advanceTimersByTime(300));
    fireEvent.change(loginInput, { target: { value: 'saved_user' } });
    fireEvent.change(passInput, { target: { value: 'saved_pass' } });

    expect(screen.queryByText('Автовход…')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ВОЙТИ' })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1500));
    expect(mockLogin).not.toHaveBeenCalled();

    clickSubmitButton();
    await flushMicrotasks();
    expect(mockLogin).toHaveBeenCalledWith({ username: 'saved_user', password: 'saved_pass' }, true);
  });

  it('unlocks readonly inputs on focus/click, toggles password visibility, Caps Lock, and rememberMe', () => {
    setMatchMedia({ reducedMotion: true });
    renderLogin();
    openLoginWindow();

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

    const capsEvent = new KeyboardEvent('keydown', { key: 'A', bubbles: true, cancelable: true });
    Object.defineProperty(capsEvent, 'getModifierState', {
      value: (key: string) => key === 'CapsLock',
    });
    fireEvent(passInput, capsEvent);
    expect(screen.getByText('CAPS LOCK')).toHaveClass('show');
    fireEvent.blur(passInput);
    expect(screen.getByText('CAPS LOCK')).not.toHaveClass('show');

    const rememberCheckbox = screen.getByLabelText('ЗАПОМНИТЬ МЕНЯ');
    expect(rememberCheckbox).toBeChecked();
    fireEvent.click(rememberCheckbox);
    expect(rememberCheckbox).not.toBeChecked();
  });

  it('moves focus from login to password on smart Enter without submitting', () => {
    setMatchMedia({ reducedMotion: true });
    renderLogin();
    openLoginWindow();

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
    openLoginWindow();

    clickSubmitButton();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Введите логин');
    expect(mockLogin).not.toHaveBeenCalled();

    typeManually(screen.getByLabelText('ЛОГИН'), 'Liberty');
    clickSubmitButton();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Введите пароль');
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('stays in open state, shows Russian error alert and shakes password on failed login', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: true });
    mockLogin.mockRejectedValueOnce(new Error('Доступ запрещён'));

    renderLogin();
    openLoginWindow();
    act(() => vi.advanceTimersByTime(250));

    typeManually(screen.getByLabelText('ЛОГИН'), 'Liberty');
    typeManually(screen.getByLabelText('ПАРОЛЬ'), 'wrong');
    fireEvent.click(screen.getByLabelText('ЗАПОМНИТЬ МЕНЯ'));
    clickSubmitButton();

    await flushMicrotasks();

    expect(mockLogin).toHaveBeenCalledWith({ username: 'Liberty', password: 'wrong' }, false);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Доступ запрещён');
    expect(document.querySelector('.cap-shell')).toHaveClass('cap-shake');
    expect(document.querySelector('.cap-shell')).toHaveAttribute('data-state', 'open');
    expect(isLoginTransitioning()).toBe(false);

    act(() => {
      vi.advanceTimersByTime(350);
    });
    expect(document.querySelector('.cap-shell')).not.toHaveClass('cap-shake');

    // Axios-style 500 error is translated cleanly to Russian instead of raw English
    mockLogin.mockRejectedValueOnce(new Error('Request failed with status code 500'));
    clickSubmitButton();
    await flushMicrotasks();
    expect(screen.getByRole('alert')).toHaveTextContent('Ошибка сервера — попробуйте ещё раз');

    typeManually(screen.getByLabelText('ПАРОЛЬ'), 'wrong2');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('plays fast auth capsule (spinner → green check → quick fade) and navigates to safe returnTo', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: false });
    mockLogin.mockResolvedValueOnce(undefined);

    renderLogin('/login?returnTo=/projects');
    openLoginWindow();
    act(() => vi.advanceTimersByTime(250));

    typeManually(screen.getByLabelText('ЛОГИН'), 'Liberty');
    typeManually(screen.getByLabelText('ПАРОЛЬ'), 'secret123');
    clickSubmitButton();

    await flushMicrotasks();

    expect(mockLogin).toHaveBeenCalledWith({ username: 'Liberty', password: 'secret123' }, true);
    expect(isLoginTransitioning()).toBe(true);
    expect(screen.getByText('Вход в систему…')).toBeInTheDocument();
    expect(document.querySelector('.cap-shell')).toHaveAttribute('data-state', 'auth');

    // After 400ms switches to green check «Вход выполнен»
    act(() => {
      vi.advanceTimersByTime(420);
    });
    expect(screen.getByText('Вход выполнен')).toBeInTheDocument();
    expect(screen.queryByTestId('page-projects')).not.toBeInTheDocument();

    // After another 620ms (440 + 170) navigates cleanly to /projects
    act(() => {
      vi.advanceTimersByTime(630);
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
      openLoginWindow();
      act(() => vi.advanceTimersByTime(250));

      typeManually(screen.getByLabelText('ЛОГИН'), 'Liberty');
      typeManually(screen.getByLabelText('ПАРОЛЬ'), 'secret123');
      clickSubmitButton();

      await flushMicrotasks();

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
    openLoginWindow();
    act(() => vi.advanceTimersByTime(250));

    const loginInput = screen.getByLabelText('ЛОГИН') as HTMLInputElement;
    const passInput = screen.getByLabelText('ПАРОЛЬ') as HTMLInputElement;

    typeManually(loginInput, 'Liberty');
    typeManually(passInput, '12');
    expect(screen.queryByText('АВТОВХОД…')).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1000));
    expect(mockLogin).not.toHaveBeenCalled();

    // Manual typing valid credentials schedules fast 360ms auto-login
    typeManually(passInput, '1234');
    expect(screen.getByText('АВТОВХОД…')).toBeInTheDocument();
    expect(screen.getByText('Автовход…')).toBeInTheDocument();

    // Typing another char before 360ms resets timer
    act(() => vi.advanceTimersByTime(200));
    expect(mockLogin).not.toHaveBeenCalled();

    typeManually(passInput, '12345');
    act(() => vi.advanceTimersByTime(250));
    expect(mockLogin).not.toHaveBeenCalled();

    // Completing 360ms auto-submits cleanly without clicking «ВОЙТИ»
    act(() => vi.advanceTimersByTime(150));
    await flushMicrotasks();

    expect(mockLogin).toHaveBeenCalledTimes(1);
    expect(mockLogin).toHaveBeenCalledWith({ username: 'Liberty', password: '12345' }, true);
    expect(screen.getByText('Вход в систему…')).toBeInTheDocument();
  });

  it('switches to QR login panel, handles QR token login, and returns to password mode', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: true });

    renderLogin('/login?returnTo=/projects');
    openLoginWindow();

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
    expect(isLoginTransitioning()).toBe(false);
    expect(screen.getByTestId('page-projects')).toBeInTheDocument();
  });

  it('reads and clears revoked-session logout reason from sessionStorage on mount', () => {
    sessionStorage.setItem('nexus_logout_reason', 'Сессия отозвана с другого устройства');
    renderLogin();

    expect(screen.getByRole('status')).toHaveTextContent('Сессия отозвана с другого устройства');
    expect(sessionStorage.getItem('nexus_logout_reason')).toBeNull();
  });

  it('works cleanly when prefers-reduced-motion is enabled', () => {
    setMatchMedia({ reducedMotion: true });
    renderLogin();

    openLoginWindow();
    expect(document.querySelector('.cap-shell')).toHaveAttribute('data-state', 'open');
    expect(screen.getByLabelText('ЛОГИН')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.querySelector('.cap-shell')).toHaveAttribute('data-state', 'idle');
    expect(screen.getByText('ВОЙТИ В СИСТЕМУ')).toBeInTheDocument();
  });

  it('clears loginTransition flag on unmount during auth capsule', async () => {
    useDeterministicTimers();
    setMatchMedia({ reducedMotion: false });
    mockLogin.mockResolvedValueOnce(undefined);

    const { unmount } = renderLogin();
    openLoginWindow();
    act(() => vi.advanceTimersByTime(250));

    typeManually(screen.getByLabelText('ЛОГИН'), 'Liberty');
    typeManually(screen.getByLabelText('ПАРОЛЬ'), 'secret');
    clickSubmitButton();
    await flushMicrotasks();

    expect(isLoginTransitioning()).toBe(true);
    unmount();
    expect(isLoginTransitioning()).toBe(false);
  });
});
