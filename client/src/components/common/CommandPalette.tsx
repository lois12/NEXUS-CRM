import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search, LayoutDashboard, CheckSquare, Rocket, PartyPopper,
  Lightbulb, Users, Package, FolderOpen, BookOpen, FileText,
  Calendar, Image, Zap, ArrowRight, Plus, ClipboardList,
  Brain, ClipboardCheck, Globe, Layers, ListTodo,
} from 'lucide-react';
import { searchApi } from '../../services/api';
import { useTheme } from '../../context/ThemeContext';
import { preloadRoute } from '../../utils/routePreload';

type IconComp = typeof Search;

const typeIcons: Record<string, IconComp> = {
  user: Users,
  task: CheckSquare,
  project: Rocket,
  event: PartyPopper,
  idea: Lightbulb,
  partner: Users,
  inventory: Package,
  material: FolderOpen,
  knowledge: BookOpen,
  content: FileText,
  quiz: Brain,
  survey: ClipboardList,
  registration: ClipboardCheck,
  list: ListTodo,
  widget: Layers,
  brand: Image,
  activity: Globe,
};

const typeLabels: Record<string, string> = {
  user: 'Пользователь',
  task: 'Задача',
  project: 'Проект',
  event: 'Мероприятие',
  idea: 'Идея',
  partner: 'Партнёр',
  inventory: 'Оборудование',
  material: 'Материал',
  knowledge: 'База знаний',
  content: 'Контент',
  quiz: 'Квиз',
  survey: 'Опрос',
  registration: 'Регистрация',
  list: 'Список',
  widget: 'Виджет',
  brand: 'Банк промо',
  activity: 'Активность',
};

interface PaletteItem {
  label: string;
  icon: IconComp;
  link: string;
  type?: string;
  hint?: string;
  create?: boolean;
}

/** Stored safely in localStorage — plain primitives only (NEVER React icon objects!) */
interface StoredRecent {
  label: string;
  link: string;
  type?: string;
  create?: boolean;
}

const quickActions: PaletteItem[] = [
  { label: 'Дашборд', icon: LayoutDashboard, link: '/' },
  { label: 'Задачи', icon: CheckSquare, link: '/kanban' },
  { label: 'Контент-план', icon: Calendar, link: '/content' },
  { label: 'Проекты', icon: Rocket, link: '/projects', type: 'project' },
  { label: 'Мероприятия', icon: PartyPopper, link: '/events', type: 'event' },
  { label: 'Регистрация', icon: ClipboardCheck, link: '/registrations', type: 'registration' },
  { label: 'Опросы', icon: ClipboardList, link: '/surveys', type: 'survey' },
  { label: 'Квизы', icon: Brain, link: '/quizzes', type: 'quiz' },
  { label: 'Активности на visit-norilsk', icon: Globe, link: '/ny2027', type: 'activity' },
  { label: 'Материалы', icon: FolderOpen, link: '/materials', type: 'material' },
  { label: 'Генератор изображений', icon: Image, link: '/images' },
  { label: 'AI Чат', icon: Zap, link: '/ai-chat' },
  { label: 'База знаний', icon: BookOpen, link: '/knowledge', type: 'knowledge' },
  { label: 'Списки', icon: ListTodo, link: '/lists', type: 'list' },
  { label: 'Виджеты', icon: Layers, link: '/widgets', type: 'widget' },
  { label: 'Создать пост', icon: Plus, link: '/content?new=1', hint: 'Ctrl+N', create: true },
  { label: 'Новый опрос', icon: Plus, link: '/surveys?new=1', create: true },
  { label: 'Новая задача', icon: Plus, link: '/kanban?new=1', create: true },
  { label: 'Новая идея', icon: Plus, link: '/ideas?new=1', create: true },
];

const RECENT_KEY = 'nexus_cmd_recent';

/** Guard against plain objects / undefined / corrupted localStorage values causing React error #130 */
function isRenderableComponent(comp: unknown): comp is IconComp {
  if (typeof comp === 'function') return true;
  if (typeof comp === 'object' && comp !== null && '$$typeof' in comp) return true;
  return false;
}

function resolveSafeIcon(item: { icon?: unknown; type?: string; link?: string; create?: boolean }): IconComp {
  if (isRenderableComponent(item.icon)) return item.icon;
  if (item.type && isRenderableComponent(typeIcons[item.type])) return typeIcons[item.type];
  if (item.create) return Plus;
  if (item.link) {
    const baseLink = item.link.split('?')[0];
    const quick = quickActions.find((q) => q.link === item.link || q.link === baseLink);
    if (quick && isRenderableComponent(quick.icon)) return quick.icon;
    if (baseLink.startsWith('/projects')) return Rocket;
    if (baseLink.startsWith('/events')) return PartyPopper;
    if (baseLink.startsWith('/content')) return Calendar;
    if (baseLink.startsWith('/registrations')) return ClipboardCheck;
    if (baseLink.startsWith('/surveys')) return ClipboardList;
    if (baseLink.startsWith('/quizzes')) return Brain;
    if (baseLink.startsWith('/ny2027')) return Globe;
    if (baseLink.startsWith('/knowledge')) return BookOpen;
    if (baseLink.startsWith('/lists')) return ListTodo;
    if (baseLink.startsWith('/widgets')) return Layers;
    if (baseLink.startsWith('/materials')) return FolderOpen;
    if (baseLink.startsWith('/kanban')) return CheckSquare;
    if (baseLink.startsWith('/users')) return Users;
  }
  return ArrowRight;
}

function loadRecent(): PaletteItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const cleaned: StoredRecent[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const link = typeof item.link === 'string' ? item.link.trim() : '';
      if (!link) continue;
      const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim() : link;
      const type = typeof item.type === 'string' ? item.type : undefined;
      const create = Boolean(item.create);
      cleaned.push({ label, link, type, create });
      if (cleaned.length >= 6) break;
    }
    // Rewrite clean primitive-only records if old corrupted data (e.g. icon: {}) was present
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(cleaned)); } catch { /* ignore */ }
    return cleaned.map((r) => ({
      ...r,
      icon: resolveSafeIcon(r),
    }));
  } catch {
    try { localStorage.removeItem(RECENT_KEY); } catch { /* ignore */ }
    return [];
  }
}

function pushRecent(item: { label?: string; title?: string; link: string; type?: string; create?: boolean }) {
  try {
    const existing: StoredRecent[] = [];
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    if (Array.isArray(raw)) {
      for (const x of raw) {
        if (x && typeof x === 'object' && typeof x.link === 'string' && x.link && x.link !== item.link) {
          existing.push({
            label: typeof x.label === 'string' && x.label.trim() ? x.label.trim() : x.link,
            link: x.link,
            type: typeof x.type === 'string' ? x.type : undefined,
            create: Boolean(x.create),
          });
        }
      }
    }
    const nextItem: StoredRecent = {
      label: (item.label || item.title || item.link).trim(),
      link: item.link,
      type: item.type,
      create: Boolean(item.create),
    };
    const list = [nextItem, ...existing].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch { /* noop */ }
}

export default function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [recent, setRecent] = useState<PaletteItem[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key?.toLowerCase();
      const wantsPalette =
        ((e.ctrlKey || e.metaKey) && (key === 'k')) ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && (key === 'p' || key === 'k')) ||
        (e.altKey && key === 'k') ||
        ((e.ctrlKey || e.metaKey) && key === 'p' && e.shiftKey);
      if (wantsPalette) {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };

    const openFromUi = () => setIsOpen(true);
    window.addEventListener('nexus-open-palette', openFromUi as EventListener);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('nexus-open-palette', openFromUi as EventListener);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      setQuery('');
      setResults([]);
      setSelectedIndex(0);
      setRecent(loadRecent());
    }
  }, [isOpen]);

  // Search
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSelectedIndex(0);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timeout = setTimeout(async () => {
      try {
        const res = await searchApi.search(q);
        if (cancelled) return;
        if (res.success && Array.isArray(res.data)) {
          setResults(res.data.filter((item: any) => item && typeof item === 'object' && typeof item.link === 'string'));
          setSelectedIndex(0);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [query]);

  // Local quick section matches so typing "проекты" / "мандарины" / "регистрация" always navigates cleanly
  const matchedQuickSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return quickActions
      .filter((a) => {
        const hay = a.label.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 4);
  }, [query]);

  const combinedResults = useMemo(() => {
    const seenLinks = new Set(results.map((r) => r.link));
    const sectionHits = matchedQuickSections
      .filter((q) => !seenLinks.has(q.link))
      .map((q) => ({
        id: `nav-${q.link}`,
        title: q.label,
        subtitle: 'Раздел CRM',
        type: q.type || 'nav',
        link: q.link,
        avatar: '',
        _icon: q.icon,
      }));
    return [...results.slice(0, 24), ...sectionHits];
  }, [results, matchedQuickSections]);

  const handleSelect = useCallback(
    (item: { link: string; label?: string; title?: string; type?: string; create?: boolean }) => {
      if (!item?.link) return;
      const link = item.link;
      try {
        preloadRoute(link);
        pushRecent({
          label: item.label,
          title: item.title,
          link,
          type: item.type,
          create: item.create,
        });
      } catch { /* ignore storage errors */ }
      navigate(link);
      setIsOpen(false);
    },
    [navigate]
  );

  const showQuickActions = query.trim().length < 2;
  const { themeName } = useTheme();
  const isLight = themeName === 'office-light';

  const c = {
    overlay: isLight ? 'rgba(15,23,32,0.35)' : 'rgba(0,0,0,0.6)',
    panel: isLight
      ? 'linear-gradient(135deg, rgba(255,255,255,0.98), rgba(244,246,248,0.99))'
      : 'linear-gradient(135deg, rgba(20,20,35,0.98), rgba(10,10,20,0.99))',
    panelBorder: isLight ? 'rgba(15,118,110,0.15)' : 'rgba(255,255,255,0.08)',
    panelShadow: isLight
      ? '0 24px 64px rgba(15,23,32,0.18)'
      : '0 24px 64px rgba(0,0,0,0.6)',
    divider: isLight ? 'rgba(15,118,110,0.12)' : 'rgba(255,255,255,0.06)',
    text: isLight ? '#1a2332' : '#e0e0e0',
    textSoft: isLight ? '#4a5568' : '#c0c0d0',
    textMuted: isLight ? '#718096' : '#8a8aa0',
    textFaint: isLight ? '#94a3b8' : '#5a5a70',
    hoverBg: isLight ? 'rgba(15,118,110,0.10)' : 'rgba(0,255,136,0.08)',
    chipBg: isLight ? 'rgba(15,118,110,0.08)' : 'rgba(255,255,255,0.05)',
    chipBorder: isLight ? 'rgba(15,118,110,0.12)' : 'rgba(255,255,255,0.08)',
    accent: isLight ? '#0d9488' : '#00d4ff',
    iconBg: isLight ? 'rgba(15,118,110,0.12)' : 'rgba(255,255,255,0.03)',
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const items = !showQuickActions ? combinedResults : [...recent, ...quickActions];
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (items.length > 0) setSelectedIndex((prev) => Math.min(prev + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length > 0) setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!showQuickActions && combinedResults[selectedIndex]) {
        handleSelect(combinedResults[selectedIndex]);
      } else if (showQuickActions && items[selectedIndex]) {
        handleSelect(items[selectedIndex]);
      }
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[200] flex items-start justify-center pt-[12vh] px-3"
          style={{ background: c.overlay, backdropFilter: 'blur(4px)' }}
          onClick={() => setIsOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            transition={{ duration: 0.15 }}
            className="w-full max-w-lg rounded-2xl overflow-hidden"
            style={{ background: c.panel, border: `1px solid ${c.panelBorder}`, boxShadow: c.panelShadow }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Input */}
            <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: `1px solid ${c.divider}` }}>
              <Search className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--color-primary)' }} />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Поиск по всей CRM..."
                className="flex-1 bg-transparent text-sm outline-none font-mono"
                style={{ color: c.text }}
              />
              <kbd className="px-2 py-0.5 rounded text-[10px] font-mono" style={{ background: c.chipBg, color: c.textFaint, border: `1px solid ${c.chipBorder}` }}>ESC</kbd>
            </div>

            {/* Results */}
            <div className="max-h-[65vh] overflow-y-auto py-2">
              {showQuickActions ? (
                <>
                  {recent.length > 0 && (
                    <>
                      <div className="px-5 py-1.5">
                        <span className="text-[10px] font-mono tracking-wider" style={{ color: c.textFaint }}>НЕДАВНИЕ</span>
                      </div>
                      {recent.map((action, i) => {
                        const ActionIcon = resolveSafeIcon(action);
                        const active = selectedIndex === i;
                        return (
                          <button
                            key={'r-' + action.link + '-' + i}
                            type="button"
                            onClick={() => handleSelect(action)}
                            className="w-full flex items-center gap-3 px-5 py-2 transition-colors text-left"
                            style={active ? { background: c.hoverBg } : {}}
                            onMouseEnter={() => { setSelectedIndex(i); preloadRoute(action.link); }}
                            onFocus={() => preloadRoute(action.link)}
                          >
                            <ActionIcon className="w-3.5 h-3.5 flex-shrink-0" style={{ color: active ? 'var(--color-primary)' : c.textFaint }} />
                            <span className="text-xs flex-1 truncate" style={{ color: active ? c.text : c.textMuted }}>{action.label}</span>
                          </button>
                        );
                      })}
                    </>
                  )}
                  <div className="px-5 py-1.5">
                    <span className="text-[10px] font-mono tracking-wider" style={{ color: c.textFaint }}>БЫСТРЫЙ ДОСТУП</span>
                  </div>
                  {quickActions.map((action, i) => {
                    const ActionIcon = resolveSafeIcon(action);
                    const idx = recent.length + i;
                    const active = selectedIndex === idx;
                    return (
                      <button
                        key={action.link}
                        type="button"
                        onClick={() => handleSelect(action)}
                        className="w-full flex items-center gap-3 px-5 py-2.5 transition-colors text-left"
                        style={active ? { background: c.hoverBg } : {}}
                        onMouseEnter={() => { setSelectedIndex(idx); preloadRoute(action.link); }}
                        onFocus={() => preloadRoute(action.link)}
                      >
                        <ActionIcon className="w-4 h-4 flex-shrink-0" style={{ color: active ? 'var(--color-primary)' : action.create ? c.accent : c.textFaint }} />
                        <span className="text-sm flex-1 truncate" style={{ color: active ? c.text : action.create ? c.textSoft : c.textMuted }}>{action.label}</span>
                        {action.hint && (
                          <kbd className="px-1.5 py-0.5 rounded text-[9px] font-mono" style={{ background: c.chipBg, color: c.textFaint }}>{action.hint}</kbd>
                        )}
                        <ArrowRight className="w-3 h-3 flex-shrink-0 opacity-0 group-hover:opacity-100" style={{ color: c.textFaint }} />
                      </button>
                    );
                  })}
                </>
              ) : loading && combinedResults.length === 0 ? (
                <div className="px-5 py-8 text-center">
                  <div className="w-5 h-5 border-2 border-t-transparent rounded-full animate-spin mx-auto" style={{ borderColor: 'var(--color-primary)', borderTopColor: 'transparent' }} />
                </div>
              ) : combinedResults.length > 0 ? (
                <>
                  <div className="px-5 py-1.5 flex items-center justify-between">
                    <span className="text-[10px] font-mono tracking-wider" style={{ color: c.textFaint }}>
                      РЕЗУЛЬТАТЫ ({combinedResults.length})
                    </span>
                    {loading && <span className="text-[10px] font-mono" style={{ color: c.textFaint }}>поиск…</span>}
                  </div>
                  {combinedResults.map((r, i) => {
                    const ResultIcon = resolveSafeIcon({ icon: r._icon || typeIcons[r.type], type: r.type, link: r.link });
                    const active = selectedIndex === i;
                    return (
                      <button
                        key={`${r.type}-${r.id}`}
                        type="button"
                        onClick={() => handleSelect(r)}
                        className="w-full flex items-center gap-3 px-5 py-2.5 transition-colors text-left"
                        style={active ? { background: c.hoverBg } : {}}
                        onMouseEnter={() => { setSelectedIndex(i); preloadRoute(r.link); }}
                        onFocus={() => preloadRoute(r.link)}
                      >
                        <div
                          className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 overflow-hidden"
                          style={{ background: active ? c.hoverBg : c.iconBg }}
                        >
                          {r.avatar ? (
                            <img src={r.avatar} alt="" className="w-full h-full object-cover rounded-lg" />
                          ) : (
                            <ResultIcon className="w-3.5 h-3.5" style={{ color: active ? 'var(--color-primary)' : c.textFaint }} />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="text-sm truncate block" style={{ color: active ? c.text : c.textSoft }}>{r.title}</span>
                          <span className="text-[10px] font-mono truncate block" style={{ color: c.textFaint }}>
                            {typeLabels[r.type] || 'Раздел'}{r.subtitle ? ` · ${r.subtitle}` : ''}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </>
              ) : (
                <div className="px-5 py-8 text-center space-y-1">
                  <p className="text-xs font-mono" style={{ color: c.textFaint }}>Ничего не найдено</p>
                  <p className="text-[11px]" style={{ color: c.textMuted }}>Попробуйте другое слово или часть названия</p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center gap-4 px-5 py-2.5" style={{ borderTop: `1px solid ${c.divider}` }}>
              <div className="flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded text-[9px] font-mono" style={{ background: c.chipBg, color: c.textFaint }}>↑↓</kbd>
                <span className="text-[9px] font-mono" style={{ color: c.textFaint }}>навигация</span>
              </div>
              <div className="flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded text-[9px] font-mono" style={{ background: c.chipBg, color: c.textFaint }}>Enter</kbd>
                <span className="text-[9px] font-mono" style={{ color: c.textFaint }}>выбрать</span>
              </div>
              <div className="flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded text-[9px] font-mono" style={{ background: c.chipBg, color: c.textFaint }}>Ctrl+K</kbd>
                <span className="text-[9px] font-mono" style={{ color: c.textFaint }}>открыть</span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
