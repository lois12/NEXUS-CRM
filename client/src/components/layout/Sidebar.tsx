import { useState, useEffect } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { preloadRoute } from '../../utils/routePreload';
import {
  LayoutDashboard,
  LogOut,
  X,
  Package,
  ChevronRight,
  ArrowLeft,
  Briefcase,
  Wrench,
  Shield,
  UserCircle,
  Globe,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  CloudSun,
  BookOpen,
  Zap,
} from 'lucide-react';

export interface NavChild {
  to: string;
  label: string;
  roles: string[];
}

interface NavGroup {
  id: string;
  icon: typeof LayoutDashboard;
  label: string;
  roles: string[];
  children: NavChild[];
}

// Role lists for nav — new 4 roles + legacy aliases kept working via hasRole expansion
const ALL = ['super_admin', 'руководитель', 'информационный', 'туризм', 'редактор', 'smm', 'документовед', 'мол'];
const WRITE = ['super_admin', 'руководитель', 'информационный', 'туризм', 'редактор', 'smm', 'документовед'];
const BOSS_ONLY = ['super_admin', 'руководитель'];
const SUPER_ONLY = ['super_admin'];
const INVENTORY_ROLES = ['super_admin', 'руководитель', 'туризм', 'мол'];

export const navGroups: NavGroup[] = [
  {
    id: 'dashboard',
    icon: LayoutDashboard,
    label: 'Дашборд',
    roles: ALL,
    children: [{ to: '/', label: 'Обзор', roles: ALL }],
  },
  {
    id: 'profile',
    icon: UserCircle,
    label: 'Личный кабинет',
    roles: ALL,
    children: [
      { to: '/kanban', label: 'Мои задачи', roles: ALL },
      { to: '/profile', label: 'Профиль', roles: ALL },
    ],
  },
  {
    id: 'info',
    icon: Briefcase,
    label: 'Контент и медиа',
    roles: ALL,
    children: [
      { to: '/content', label: 'Контент-план', roles: ALL },
      { to: '/analytics', label: 'Аналитика', roles: ALL },
      { to: '/brandbank', label: 'Банк промо', roles: ALL },
      { to: '/partners', label: 'Партнёры', roles: WRITE },
    ],
  },
  {
    id: 'tourism',
    icon: Globe,
    label: 'Мероприятия и проекты',
    roles: ALL,
    children: [
      { to: '/events', label: 'Мероприятия', roles: ALL },
      { to: '/projects', label: 'Проекты', roles: ALL },
    ],
  },
  {
    id: 'activity',
    icon: Zap,
    label: 'Активность',
    roles: ALL,
    children: [
      { to: '/registrations', label: 'Регистрация', roles: ALL },
      { to: '/quizzes', label: 'Квизы', roles: ['super_admin', 'руководитель', 'информационный', 'туризм', 'редактор', 'smm', 'документовед'] },
      { to: '/surveys', label: 'Опросы', roles: ALL },
      { to: '/ny2027', label: 'Активности на visit-norilsk', roles: ALL },
    ],
  },
  {
    id: 'tools',
    icon: Wrench,
    label: 'Инструменты',
    roles: ALL,
    children: [
      { to: '/qr', label: 'QR-генератор', roles: ALL },
      { to: '/image-converter', label: 'Конвертер изображений', roles: ALL },
      { to: '/doc-converter', label: 'Конвертер документов', roles: ALL },
      { to: '/photo-collage', label: 'Коллаж из фото', roles: ALL },
      { to: '/frames', label: 'Рамка (аврора)', roles: ALL },
      { to: '/short-links', label: 'Сокращатель ссылок', roles: ALL },
      { to: '/bg-remover', label: 'Удаление фона', roles: ALL },
      { to: '/random', label: 'Рандомайзер', roles: ALL },
      { to: '/ping', label: 'IP Ping', roles: ALL },
    ],
  },
  {
    id: 'ai-creative',
    icon: Sparkles,
    label: 'AI и Креатив',
    roles: ALL,
    children: [
      { to: '/ai-chat', label: 'AI Чат', roles: ALL },
      { to: '/images', label: 'Генератор изображений', roles: WRITE },
      { to: '/aurora', label: 'Северное сияние', roles: ALL },
    ],
  },
  {
    id: 'workspace',
    icon: BookOpen,
    label: 'Рабочее пространство',
    roles: ALL,
    children: [
      { to: '/knowledge', label: 'База знаний', roles: ALL },
      { to: '/ideas', label: 'Идеи', roles: ALL },
      { to: '/widgets', label: 'Виджеты', roles: ALL },
      { to: '/lists', label: 'Списки', roles: ALL },
      { to: '/materials', label: 'Материалы (файлы)', roles: ALL },
    ],
  },
  {
    id: 'weather',
    icon: CloudSun,
    label: 'Погода',
    roles: ALL,
    children: [{ to: '/weather', label: 'Погода', roles: ALL }],
  },
  {
    id: 'mol',
    icon: Package,
    label: 'Оборудование',
    roles: INVENTORY_ROLES,
    children: [
      { to: '/inventory', label: 'Список', roles: INVENTORY_ROLES },
    ],
  },
  {
    id: 'admin',
    icon: Shield,
    label: 'Администратор',
    roles: BOSS_ONLY,
    children: [
      { to: '/users', label: 'Пользователи', roles: BOSS_ONLY },
      { to: '/admin/monitoring', label: 'Управление NEXUS', roles: SUPER_ONLY },
      { to: '/admin/activity', label: 'Активность и сессии', roles: SUPER_ONLY },
    ],
  },
];

const activeLift = {
  color: 'var(--color-primary)',
  boxShadow: 'var(--depth-contact), var(--depth-rim-top), inset 0 0 14px -2px var(--color-glow), 0 0 16px -6px var(--color-glow)',
};

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

function findGroupForPath(pathname: string, hasRole: (roles: string[]) => boolean): string | null {
  let bestGroupId: string | null = null;
  let bestLen = -1;
  for (const g of navGroups) {
    const accessible = g.children.filter((c) => hasRole(c.roles));
    if (accessible.length <= 1) continue;
    for (const c of accessible) {
      const match = c.to === '/' ? pathname === '/' : (pathname === c.to || pathname.startsWith(c.to + '/'));
      if (match && c.to.length > bestLen) {
        bestLen = c.to.length;
        bestGroupId = g.id;
      }
    }
  }
  return bestGroupId;
}

export default function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { logout, hasRole } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('nexus_sidebar_collapsed') === 'true'; } catch { return false; }
  });
  const [activeGroup, setActiveGroup] = useState<string | null>(() =>
    findGroupForPath(location.pathname, hasRole)
  );

  const isCollapsed = isDesktop && collapsed;

  // Keep sidebar submenu in sync when navigating via breadcrumbs, search or back/forward
  useEffect(() => {
    if (isDesktop && !isCollapsed) {
      setActiveGroup(findGroupForPath(location.pathname, hasRole));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, isDesktop, isCollapsed]);

  // Track desktop vs mobile viewport so desktop collapse never breaks mobile drawer
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Lock background scroll while the mobile drawer is open + close on Escape
  useEffect(() => {
    if (isDesktop || !isOpen) return;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveGroup(null);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [isDesktop, isOpen, onClose]);

  // Close mobile drawer whenever route changes
  useEffect(() => {
    if (!isDesktop && isOpen) {
      setActiveGroup(null);
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  const toggleCollapsed = () => {
    setCollapsed(prev => {
      const next = !prev;
      try { localStorage.setItem('nexus_sidebar_collapsed', String(next)); } catch { /* ignore */ }
      if (next) setActiveGroup(null);
      return next;
    });
  };

  // Close the drawer and return the menu to the top level
  const closeMenu = () => {
    if (isOpen) setActiveGroup(null);
    onClose();
  };

  const filteredGroups = navGroups
    .filter(g => hasRole(g.roles));

  const currentGroup = activeGroup ? navGroups.find(g => g.id === activeGroup) : null;
  const filteredChildren = currentGroup?.children.filter(c => hasRole(c.roles)) || [];

  // If single-child group, go directly to that page
  const handleGroupClick = (group: NavGroup) => {
    const accessible = group.children.filter(c => hasRole(c.roles));
    if (accessible.length === 1) {
      preloadRoute(accessible[0].to);
      navigate(accessible[0].to);
      closeMenu();
      return;
    }
    for (const c of accessible) preloadRoute(c.to);
    setActiveGroup(group.id);
  };

  const preloadGroupChildren = (group: NavGroup) => {
    for (const c of group.children) {
      if (hasRole(c.roles)) preloadRoute(c.to);
    }
  };

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[2px] z-40 md:hidden nx-menu-swap"
          onClick={closeMenu}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed md:static inset-y-0 left-0 z-50
          w-64 ${isCollapsed ? 'md:w-[68px]' : 'md:w-64'} nx-surface flex flex-col
          transform transition-[transform,width] duration-250 ease-out
          pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]
          ${isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        `}
        style={{
          boxShadow: 'var(--depth-ambient), var(--depth-rim-top)',
          borderRight: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
        }}
      >
        {/* Logo — big NEXUS without frame or version */}
        <div
          className={`${
            isCollapsed
              ? 'px-2 py-4 flex-col justify-center gap-3'
              : 'px-4 py-4 md:px-5 md:py-5 justify-between'
          } border-b border-white/5 flex items-center flex-shrink-0`}
        >
          {!isCollapsed ? (
            <>
              <Link
                to="/"
                onClick={() => { setActiveGroup(null); closeMenu(); }}
                onMouseEnter={() => preloadRoute('/')}
                onFocus={() => preloadRoute('/')}
                className="nx-press inline-flex items-center select-none min-w-0"
                aria-label="NEXUS — на главную"
              >
                <span
                  className="text-[28px] md:text-[32px] font-bold font-mono leading-none tracking-[0.16em] neon-text truncate"
                  style={{ color: 'var(--color-primary)' }}
                >
                  NEXUS
                </span>
              </Link>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  onClick={toggleCollapsed}
                  className="nx-press p-2 rounded-xl hover:bg-white/5 hidden md:flex"
                  aria-label="Свернуть боковое меню"
                  title="Свернуть"
                >
                  <PanelLeftClose className="w-4 h-4 text-gray-400" />
                </button>
                <button
                  onClick={closeMenu}
                  className="nx-press p-2.5 -mr-1 rounded-xl hover:bg-white/5 md:hidden"
                  aria-label="Закрыть меню"
                >
                  <X className="w-5 h-5 text-gray-400" />
                </button>
              </div>
            </>
          ) : (
            <>
              <Link
                to="/"
                onMouseEnter={() => preloadRoute('/')}
                onFocus={() => preloadRoute('/')}
                className="nx-press inline-flex items-center justify-center select-none"
                aria-label="NEXUS — на главную"
                title="NEXUS — на главную"
              >
                <span
                  className="text-[26px] font-bold font-mono leading-none neon-text"
                  style={{ color: 'var(--color-primary)' }}
                >
                  N
                </span>
              </Link>
              <button
                onClick={toggleCollapsed}
                className="nx-press p-2 rounded-xl hover:bg-white/5 hidden md:flex"
                aria-label="Развернуть боковое меню"
                title="Развернуть"
              >
                <PanelLeftOpen className="w-4 h-4 text-gray-400" />
              </button>
            </>
          )}
        </div>

        {/* Navigation */}
        <nav className={`flex-1 ${isCollapsed ? 'p-2' : 'p-3 md:p-4'} overflow-y-auto overscroll-contain`}>
          {isCollapsed ? (
            // COLLAPSED MENU — icons only (desktop)
            <div className="space-y-1">
              {filteredGroups.map(group => {
                const accessible = group.children.filter(c => hasRole(c.roles));
                const isSingle = accessible.length === 1;
                const target = accessible[0];
                const isGroupActive = group.children.some(c => c.to === '/' ? location.pathname === '/' : location.pathname.startsWith(c.to));

                if (isSingle) {
                  return (
                    <NavLink key={group.id} to={target.to} end={target.to === '/'}
                      onMouseEnter={() => preloadRoute(target.to)}
                      onFocus={() => preloadRoute(target.to)}
                      className="nx-press flex items-center justify-center w-full h-10 rounded-xl"
                      style={isGroupActive ? { background: 'color-mix(in srgb, var(--color-primary) 10%, transparent)', ...activeLift } : { color: 'var(--color-text-secondary)' }}
                      aria-label={group.label}
                      title={group.label}>
                      <group.icon className="w-5 h-5" />
                    </NavLink>
                  );
                }

                return (
                  <button key={group.id}
                    onMouseEnter={() => preloadGroupChildren(group)}
                    onFocus={() => preloadGroupChildren(group)}
                    onClick={() => { preloadGroupChildren(group); setCollapsed(false); try { localStorage.setItem('nexus_sidebar_collapsed', 'false'); } catch {} setActiveGroup(group.id); }}
                    className="nx-press flex items-center justify-center w-full h-10 rounded-xl"
                    style={isGroupActive ? { background: 'color-mix(in srgb, var(--color-primary) 10%, transparent)', ...activeLift } : { color: 'var(--color-text-secondary)' }}
                    aria-label={group.label}
                    title={group.label}>
                    <group.icon className="w-5 h-5" />
                  </button>
                );
              })}
            </div>
          ) : !activeGroup ? (
            // MAIN MENU
            <div key="main" className="space-y-1 nx-menu-swap">
              {filteredGroups.map(group => {
                const isSingle = group.children.filter(c => hasRole(c.roles)).length === 1;
                const isGroupActive = group.children.some(c => c.to === '/' ? location.pathname === '/' : location.pathname.startsWith(c.to));

                if (isSingle) {
                  const child = group.children.filter(c => hasRole(c.roles))[0];
                  return (
                    <NavLink key={group.id} to={child.to} end={child.to === '/'}
                      onClick={closeMenu}
                      onMouseEnter={() => preloadRoute(child.to)}
                      onFocus={() => preloadRoute(child.to)}
                      className={({ isActive }) =>
                        `nx-press nx-nav-item flex items-center gap-3 px-3 py-2.5 md:px-4 md:py-3 min-h-[44px] rounded-xl ${
                          isActive ? 'glass-accent nav-link-active' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
                        }`
                      }
                      style={({ isActive }) => isActive ? activeLift : {}}>
                      <group.icon className="w-5 h-5 flex-shrink-0" />
                      <span className="text-sm flex-1 font-medium">{group.label}</span>
                    </NavLink>
                  );
                }

                return (
                  <button key={group.id}
                    onMouseEnter={() => preloadGroupChildren(group)}
                    onFocus={() => preloadGroupChildren(group)}
                    onClick={() => handleGroupClick(group)}
                    className={`group nx-press nx-nav-item w-full flex items-center gap-3 px-3 py-2.5 md:px-4 md:py-3 min-h-[44px] rounded-xl ${
                      isGroupActive ? 'text-gray-200 bg-white/5' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
                    }`}>
                    <group.icon className="w-5 h-5 flex-shrink-0" />
                    <span className="text-sm font-medium flex-1 text-left">{group.label}</span>
                    <ChevronRight className="w-4 h-4 flex-shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" />
                  </button>
                );
              })}
            </div>
          ) : (
            // SUB MENU
            <div key={activeGroup} className="space-y-1 nx-menu-swap">
              <button
                onClick={() => setActiveGroup(null)}
                className="nx-press nx-nav-item w-full flex items-center gap-2 px-3 py-2.5 md:px-4 min-h-[44px] rounded-xl text-gray-400 hover:text-gray-200 hover:bg-white/5 mb-1"
              >
                <ArrowLeft className="w-4 h-4 flex-shrink-0" />
                <span className="text-sm font-mono">НАЗАД</span>
              </button>
              <div className="px-3 py-1.5 md:px-4 mb-1">
                <span className="text-xs font-mono text-gray-500 uppercase">{currentGroup?.label}</span>
              </div>
              {filteredChildren.map((child) => (
                <NavLink key={child.to} to={child.to} end={child.to === '/'}
                  onClick={closeMenu}
                  onMouseEnter={() => preloadRoute(child.to)}
                  onFocus={() => preloadRoute(child.to)}
                  className={({ isActive }) =>
                    `nx-press nx-nav-item flex items-center gap-3 px-3 py-2.5 md:px-4 md:py-3 min-h-[44px] rounded-xl ${
                      isActive ? 'glass-accent nav-link-active' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
                    }`
                  }
                  style={({ isActive }) => isActive ? activeLift : {}}>
                  <span className="text-sm font-medium leading-snug break-words">{child.label}</span>
                </NavLink>
              ))}
            </div>
          )}
        </nav>

        {/* User Info */}
        <div className={`${isCollapsed ? 'p-2' : 'p-3 md:p-4'} border-t border-white/5 flex-shrink-0`}>
          <button onClick={() => logout()}
            className={`nx-press ${isCollapsed ? 'flex items-center justify-center w-full h-10' : 'w-full flex items-center gap-3 px-4 py-2.5 min-h-[44px]'} rounded-xl text-gray-400 hover:bg-red-500/10 hover:text-red-400`}
            title="Выйти">
            <LogOut className="w-5 h-5 flex-shrink-0" />
            {!isCollapsed && <span className="text-sm font-mono">ВЫЙТИ</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
