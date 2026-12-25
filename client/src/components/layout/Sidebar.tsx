import { useState, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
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

interface NavChild {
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
      { to: '/ny2027', label: 'NY2027 результаты', roles: ALL },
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
    roles: ALL,
    children: [
      { to: '/inventory', label: 'Список', roles: ALL },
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

export default function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { logout, hasRole } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('nexus_sidebar_collapsed') === 'true');
  const [activeGroup, setActiveGroup] = useState<string | null>(() => {
    // Find multi-child group containing current path
    const found = navGroups.find(g => {
      const accessible = g.children.filter(c => hasRole(c.roles));
      return accessible.length > 1 && g.children.some(c => c.to === '/' ? location.pathname === '/' : location.pathname.startsWith(c.to));
    });
    return found ? found.id : null;
  });

  // Lock background scroll while the mobile drawer is open
  useEffect(() => {
    if (window.innerWidth >= 768) return;
    document.body.style.overflow = isOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  const toggleCollapsed = () => {
    setCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('nexus_sidebar_collapsed', String(next));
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
    // Заранее подгружаем чанки всех доступных страниц этой группы при раскрытии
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
        <div className="fixed inset-0 bg-black/60 z-40 md:hidden" onClick={closeMenu} />
      )}

      {/* Sidebar */}
      <aside className={`
          fixed md:static inset-y-0 left-0 z-50
          ${collapsed ? 'w-[68px]' : 'w-64'} nx-surface flex flex-col
          transform transition-all duration-300 ease-in-out
          ${isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        `}
        style={{
          boxShadow: 'var(--depth-ambient), var(--depth-rim-top)',
          borderRight: '1px solid color-mix(in srgb, var(--color-border) 45%, transparent)',
        }}
      >
        {/* Logo */}
        <div className={`${collapsed ? 'p-2 flex-col justify-center gap-2' : 'p-4 md:p-6 justify-between'} border-b border-white/5 flex items-center`}>
          {!collapsed && (
            <div className="nx-bezel">
              <div className="nx-core px-4 py-2">
                <h1 className="text-xl font-bold font-mono neon-text" style={{ color: 'var(--color-primary)' }}>NEXUS</h1>
                <p className="text-xs text-gray-500 font-mono">CRM // v2.12</p>
              </div>
            </div>
          )}
          {collapsed && (
            <div className="nx-bezel">
              <div className="nx-core w-9 h-9 flex items-center justify-center">
                <span className="text-lg font-bold font-mono" style={{ color: 'var(--color-primary)' }}>N</span>
              </div>
            </div>
          )}
          <div className="flex items-center gap-1">
            <button onClick={toggleCollapsed} className="nx-press p-2 rounded-xl hover:bg-white/5 hidden md:flex" aria-label={collapsed ? 'Развернуть боковое меню' : 'Свернуть боковое меню'} title={collapsed ? 'Развернуть' : 'Свернуть'}>
              {collapsed ? <PanelLeftOpen className="w-4 h-4 text-gray-400" /> : <PanelLeftClose className="w-4 h-4 text-gray-400" />}
            </button>
            <button onClick={closeMenu} className="nx-press p-2 rounded-xl hover:bg-white/5 md:hidden" aria-label="Закрыть меню">
              <X className="w-5 h-5 text-gray-400" />
            </button>
          </div>
        </div>

        {/* Navigation */}
        <nav className={`flex-1 ${collapsed ? 'p-2' : 'p-3 md:p-4'} overflow-y-auto`}>
          {collapsed ? (
            // COLLAPSED MENU — icons only
            <div className="space-y-1">
              {filteredGroups.map(group => {
                const accessible = group.children.filter(c => hasRole(c.roles));
                const isSingle = accessible.length === 1;
                const target = accessible[0];
                const isGroupActive = group.children.some(c => c.to === '/' ? location.pathname === '/' : location.pathname.startsWith(c.to));

                if (isSingle) {
                  return (
                    <NavLink key={group.id} to={target.to} end={target.to === '/'}
                      onClick={closeMenu}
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

                // Multi-child: expand sidebar and show sub-menu
                return (
                  <button key={group.id}
                    onMouseEnter={() => preloadGroupChildren(group)}
                    onFocus={() => preloadGroupChildren(group)}
                    onClick={() => { preloadGroupChildren(group); setCollapsed(false); localStorage.setItem('nexus_sidebar_collapsed', 'false'); setActiveGroup(group.id); }}
                    className="nx-press flex items-center justify-center w-full h-10 rounded-xl"
                    style={isGroupActive ? { background: 'color-mix(in srgb, var(--color-primary) 10%, transparent)', ...activeLift } : { color: 'var(--color-text-secondary)' }}
                    aria-label={group.label}
                    title={group.label}>
                    <group.icon className="w-5 h-5" />
                  </button>
                );
              })}
            </div>
          ) : (
          !activeGroup ? (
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
                          `nx-press nx-nav-item flex items-center gap-3 px-3 py-2.5 md:px-4 md:py-3 rounded-xl ${
                            isActive ? 'glass-accent nav-link-active' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
                          }`
                        }
                        style={({ isActive }) => isActive ? activeLift : {}}>
                        <group.icon className="w-5 h-5 flex-shrink-0" />
                        <span className={`text-sm flex-1 ${true ? 'font-medium' : ''}`}>{group.label}</span>
                      </NavLink>
                    );
                  }

                  return (
                    <button key={group.id}
                      onMouseEnter={() => preloadGroupChildren(group)}
                      onFocus={() => preloadGroupChildren(group)}
                      onClick={() => handleGroupClick(group)}
                      className={`group nx-press nx-nav-item w-full flex items-center gap-3 px-3 py-2.5 md:px-4 md:py-3 rounded-xl ${
                        isGroupActive ? 'text-gray-200 bg-white/5' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
                      }`}>
                      <group.icon className="w-5 h-5 flex-shrink-0" />
                      <span className="text-sm font-medium flex-1 text-left">{group.label}</span>
                      <ChevronRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </button>
                  );
                })}
              </div>
            ) : (
              // SUB MENU
              <div key={activeGroup} className="space-y-1 nx-menu-swap">
                <button onClick={() => setActiveGroup(null)}
                  className="nx-press nx-nav-item w-full flex items-center gap-2 px-3 py-2.5 md:px-4 rounded-xl text-gray-400 hover:text-gray-200 hover:bg-white/5 mb-2">
                  <ArrowLeft className="w-4 h-4" />
                  <span className="text-sm font-mono">НАЗАД</span>
                </button>
                <div className="px-3 py-2 md:px-4 mb-1">
                  <span className="text-xs font-mono text-gray-500 uppercase">{currentGroup?.label}</span>
                </div>
                {filteredChildren.map((child) => (
                  <NavLink key={child.to} to={child.to} end={child.to === '/'}
                    onClick={closeMenu}
                    onMouseEnter={() => preloadRoute(child.to)}
                    onFocus={() => preloadRoute(child.to)}
                    className={({ isActive }) =>
                      `nx-press nx-nav-item flex items-center gap-3 px-3 py-2.5 md:px-4 md:py-3 rounded-xl ${
                        isActive ? 'glass-accent nav-link-active' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
                      }`
                    }
                    style={({ isActive }) => isActive ? activeLift : {}}>
                    <span className="text-sm font-medium">{child.label}</span>
                  </NavLink>
                ))}
              </div>
            )
          )}
        </nav>

        {/* User Info */}
        <div className={`${collapsed ? 'p-2' : 'p-3 md:p-4'} border-t border-white/5`}>
          <button onClick={logout}
            className={`nx-press ${collapsed ? 'flex items-center justify-center w-full h-10' : 'w-full flex items-center gap-3 px-4 py-2.5'} rounded-xl text-gray-400 hover:bg-red-500/10 hover:text-red-400`}
            title="Выйти">
            <LogOut className="w-5 h-5" />
            {!collapsed && <span className="text-sm font-mono">ВЫЙТИ</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
