import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckSquare, Calendar, FileText, ChevronRight } from 'lucide-react';
import { contentApi, kanbanApi, eventsApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { getCached, setCached } from '../../utils/pageCache';
import type { ContentPost, KanbanTask } from '../../types';

const WEEKDAYS = ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС'];
const MYDAY_CACHE_KEY = 'dashboard:myday';

interface MyDayCache {
  tasks: KanbanTask[];
  posts: ContentPost[];
  events: any[];
}

function todayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function parseLocal(s?: string) {
  if (!s) return null;
  const d = s.includes('T') || s.includes(':') ? new Date(s) : new Date(String(s).replace(/-/g, '/'));
  return isNaN(d.getTime()) ? null : d;
}

/** Mission strip under dashboard hero — daily work at a glance */
export default function MyDay() {
  const { user } = useAuth();
  const cached = getCached<MyDayCache>(MYDAY_CACHE_KEY);
  const wasCached = Boolean(cached);
  const [tasks, setTasks] = useState<KanbanTask[]>(() => cached?.tasks ?? []);
  const [posts, setPosts] = useState<ContentPost[]>(() => cached?.posts ?? []);
  const [events, setEvents] = useState<any[]>(() => cached?.events ?? []);
  const [now] = useState(() => new Date());

  useEffect(() => {
    const k = todayKey(new Date());
    (async () => {
      try {
        const [t, c, e] = await Promise.all([
          kanbanApi.getAll(false).catch(() => ({ data: [] as any[] })),
          contentApi.getAll().catch(() => ({ data: [] as any[] })),
          eventsApi.getAll().catch(() => ({ data: [] as any[] })),
        ]);
        const nextTasks: KanbanTask[] = ((t as any).data || [])
          .filter((x: KanbanTask) => {
            if (x.status === 'done') return false;
            // просроченные задачи в «Мой день» не показываем
            const due = parseLocal(x.dueDate || undefined);
            if (due) {
              const todayStart = new Date();
              todayStart.setHours(0, 0, 0, 0);
              if (due.getTime() < todayStart.getTime()) return false;
            }
            return true;
          })
          .slice(0, 4);
        const nextPosts: ContentPost[] = ((c as any).data || []).filter((p: ContentPost) => {
          const d = parseLocal(p.scheduledDate);
          return d && todayKey(d) === k;
        });
        const nextEvents: any[] = ((e as any).data || []).filter((ev: any) => {
          const d = parseLocal(ev.date || ev.eventDate || ev.start);
          return d && todayKey(d) === k;
        });
        setTasks(nextTasks);
        setPosts(nextPosts);
        setEvents(nextEvents);
        setCached<MyDayCache>(MYDAY_CACHE_KEY, { tasks: nextTasks, posts: nextPosts, events: nextEvents });
      } catch { /* soft */ }
    })();
  }, []);

  const month = now.toLocaleDateString('ru-RU', { month: 'long' });
  const day = now.getDate();
  const wd = WEEKDAYS[(now.getDay() + 6) % 7];

  return (
    <motion.div
      initial={wasCached ? { opacity: 0.7, y: 6 } : { opacity: 0, y: 28 }}
      animate={{ opacity: 1, y: 0 }}
      transition={wasCached ? { duration: 0.2, ease: 'easeOut' } : { duration: 0.55, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
      className="relative z-20"
    >
      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-3 md:gap-4">
        {/* date / identity — asymmetric anchor */}
        <div className="hud-panel nx-tile nx-rise nx-rise-1 relative p-5 md:p-7 min-h-[180px] flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] tracking-[0.28em] mb-2" style={{ color: 'var(--color-primary)' }}>
                MISSION · СЕГОДНЯ
              </p>
              <h2 className="font-mono text-3xl md:text-5xl font-bold tracking-tight text-white leading-none">
                {String(day).padStart(2, '0')}
              </h2>
              <p className="font-mono text-xs md:text-sm mt-2 text-gray-400 tracking-widest uppercase">
                {month} · {wd}
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-[10px] text-gray-500 tracking-widest">ОПЕРАТОР</p>
              <p className="font-mono text-xs mt-1 truncate max-w-[140px]" style={{ color: 'var(--color-primary)' }}>
                {user?.fullName || user?.username || '—'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4 mt-4">
            <Stat label="ЗАДАЧИ" value={tasks.length} to="/kanban" />
            <Stat label="ПОСТЫ" value={posts.length} to="/content" />
            <Stat label="СОБЫТИЯ" value={events.length} to="/events" />
          </div>
        </div>

        {/* tasks */}
        <div className="hud-panel nx-tile nx-rise nx-rise-2 p-4 md:p-5 flex flex-col">
          <PanelHead icon={<CheckSquare className="w-3.5 h-3.5" />} title="МОИ ЗАДАЧИ" to="/kanban" />
          <ul className="mt-3 space-y-2 flex-1">
            {tasks.length === 0 && <EmptyLine text="нет активных задач" />}
            {tasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-xs font-mono text-gray-300">
                <span
                  className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                  style={{
                    background:
                      t.priority === 'urgent' || t.priority === 'high'
                        ? '#ff6b6b'
                        : t.priority === 'medium'
                          ? '#eab308'
                          : 'var(--color-primary)',
                  }}
                />
                <span className="truncate">{t.title}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* posts — отдельная полная строка */}
        <div className="lg:col-span-2 hud-panel nx-tile nx-rise nx-rise-3 p-4 md:p-5">
          <PanelHead icon={<FileText className="w-3.5 h-3.5" />} title="ПОСТЫ НА СЕГОДНЯ" to="/content" />
          <div className="mt-3 space-y-2">
            {posts.length === 0 && <EmptyLine text="публикаций нет" />}
            {posts.slice(0, 3).map((p) => (
              <div key={p.id} className="text-xs">
                <p className="font-mono text-gray-200 truncate">{p.title}</p>
                <p className="font-mono text-[10px] text-gray-500 uppercase">
                  {(p.platforms?.length ? p.platforms : [p.platform]).join(' · ')} · {p.status}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* events — отдельная полная строка */}
        <div className="lg:col-span-2 hud-panel nx-tile nx-rise nx-rise-4 p-4 md:p-5">
          <PanelHead icon={<Calendar className="w-3.5 h-3.5" />} title="МЕРОПРИЯТИЯ" to="/events" />
          <div className="mt-2">
            {events.length === 0 ? (
              <EmptyLine text="событий нет" />
            ) : (
              <p className="text-xs font-mono text-gray-300 truncate">{events[0]?.title || events[0]?.name}</p>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function Stat({ label, value, to }: { label: string; value: number; to: string }) {
  return (
    <Link
      to={to}
      className="nx-press group flex items-baseline gap-1.5 rounded-lg px-3 py-2 bg-white/5 [box-shadow:var(--depth-contact),var(--depth-rim-top),var(--depth-rim-bottom)]"
    >
      <span className="font-mono text-xl md:text-2xl font-bold" style={{ color: 'var(--color-primary)' }}>
        {value}
      </span>
      <span className="font-mono text-[9px] tracking-widest text-gray-500 group-hover:text-gray-300 transition-colors">
        {label}
      </span>
    </Link>
  );
}

function PanelHead({ icon, title, to }: { icon: React.ReactNode; title: string; to: string }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <h3 className="nx-eyebrow">
          {icon}
          {title}
        </h3>
        <Link to={to} className="nx-press text-gray-600 hover:text-[var(--color-primary)] transition-colors flex-shrink-0" aria-label={title}>
          <ChevronRight className="w-4 h-4" />
        </Link>
      </div>
      <div className="nx-divider mt-2" />
    </div>
  );
}

function EmptyLine({ text }: { text: string }) {
  return <p className="font-mono text-[11px] text-gray-600">// {text}</p>;
}
