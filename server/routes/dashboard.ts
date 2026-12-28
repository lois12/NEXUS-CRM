import { Router, Response } from 'express';
import os from 'os';
import fs from 'fs';
import path from 'path';
import { get, query, run, backupDatabase } from '../db/database';
import { authenticateToken, requireRole, AuthRequest } from '../middleware/auth';
import { DB_PATH, UPLOADS_DIR, DB_BACKUP_DIR } from '../paths';
import { asyncAuthHandler, HttpError } from '../middleware/errorHandler';
import { getAutoBackupStatus, runDailyBackup } from '../services/autoBackup';
import { logActivity } from '../utils/activityLogger';
import { getActivityLog, exportActivityCsv } from '../controllers/activityController';

const router = Router();

// Per-page maintenance (paths). Public GET, super_admin write.
// Persisted in app_settings so it survives restarts.
const MAINT_KEY = 'maintenancePages';
const EFFECTS_KEY = 'siteEffects';

export type ActiveSiteEffectKind =
  // Seasons & nature
  | 'snow'
  | 'autumn'
  | 'spring'
  | 'summer'
  | 'rain'
  | 'storm'
  | 'fog'
  | 'sakura'
  | 'fireflies'
  | 'indian_summer'
  | 'frost'
  // Norilsk & North
  | 'aurora'
  | 'blizzard'
  | 'polar_night'
  // Holidays & events
  | 'newyear'
  | 'confetti'
  | 'fireworks'
  | 'victory_day'
  | 'norilsk_day'
  | 'halloween'
  // NEXUS & cyberpunk
  | 'matrix'
  | 'cyber_scan'
  | 'glitch_pulse'
  // Interactive
  | 'cursor_trail'
  | 'click_burst';

export type SiteEffectKind = 'none' | ActiveSiteEffectKind;
export type SiteEffectIntensity = 'low' | 'medium' | 'high';
export type CursorTrailStyle = 'neon' | 'gold' | 'snow';
export type ClickBurstStyle = 'neon' | 'confetti' | 'hearts';

const ACTIVE_EFFECTS: ActiveSiteEffectKind[] = [
  'snow', 'autumn', 'spring', 'summer', 'rain', 'storm', 'fog', 'sakura', 'fireflies', 'indian_summer', 'frost',
  'aurora', 'blizzard', 'polar_night',
  'newyear', 'confetti', 'fireworks', 'victory_day', 'norilsk_day', 'halloween',
  'matrix', 'cyber_scan', 'glitch_pulse',
  'cursor_trail', 'click_burst',
];
const VALID_EFFECTS: SiteEffectKind[] = ['none', ...ACTIVE_EFFECTS];
const VALID_INTENSITIES: SiteEffectIntensity[] = ['low', 'medium', 'high'];
const VALID_TRAIL_STYLES: CursorTrailStyle[] = ['neon', 'gold', 'snow'];
const VALID_BURST_STYLES: ClickBurstStyle[] = ['neon', 'confetti', 'hearts'];

export interface SiteEffectsConfig {
  /** Primary active effect (legacy compatibility: effects[0] || 'none') */
  effect: SiteEffectKind;
  /** All currently enabled effects (multiple can run simultaneously) */
  effects: ActiveSiteEffectKind[];
  intensity: SiteEffectIntensity;
  showOnPublic: boolean;
  sunCorner: 'right' | 'left';
  sunMotes: boolean;
  cursorTrailStyle: CursorTrailStyle;
  clickBurstStyle: ClickBurstStyle;
  newYear: {
    tree: boolean;
    gifts: boolean;
    bells: boolean;
    stars: boolean;
    balls: boolean;
    snow: boolean;
  };
  updatedAt?: string | null;
}

const DEFAULT_EFFECTS_CONFIG: SiteEffectsConfig = {
  effect: 'none',
  effects: [],
  intensity: 'medium',
  showOnPublic: true,
  sunCorner: 'right',
  sunMotes: true,
  cursorTrailStyle: 'neon',
  clickBurstStyle: 'neon',
  newYear: {
    tree: true,
    gifts: true,
    bells: true,
    stars: true,
    balls: true,
    snow: true,
  },
  updatedAt: null,
};

function normalizeActiveEffects(src: any): ActiveSiteEffectKind[] {
  if (Array.isArray(src?.effects)) {
    const set = new Set<ActiveSiteEffectKind>();
    for (const item of src.effects) {
      if (ACTIVE_EFFECTS.includes(item)) set.add(item);
    }
    return ACTIVE_EFFECTS.filter((k) => set.has(k));
  }
  if (ACTIVE_EFFECTS.includes(src?.effect)) {
    return [src.effect as ActiveSiteEffectKind];
  }
  return [];
}

function normalizeEffectsConfig(raw: any): SiteEffectsConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const effects = normalizeActiveEffects(src);
  const effect: SiteEffectKind = effects[0] ?? 'none';
  const intensity: SiteEffectIntensity = VALID_INTENSITIES.includes(src.intensity) ? src.intensity : 'medium';
  const cursorTrailStyle: CursorTrailStyle = VALID_TRAIL_STYLES.includes(src.cursorTrailStyle) ? src.cursorTrailStyle : 'neon';
  const clickBurstStyle: ClickBurstStyle = VALID_BURST_STYLES.includes(src.clickBurstStyle) ? src.clickBurstStyle : 'neon';
  const nySrc = src.newYear && typeof src.newYear === 'object' ? src.newYear : {};
  return {
    effect,
    effects,
    intensity,
    showOnPublic: src.showOnPublic !== false,
    sunCorner: src.sunCorner === 'left' ? 'left' : 'right',
    sunMotes: src.sunMotes !== false,
    cursorTrailStyle,
    clickBurstStyle,
    newYear: {
      tree: nySrc.tree !== false,
      gifts: nySrc.gifts !== false,
      bells: nySrc.bells !== false,
      stars: nySrc.stars !== false,
      balls: nySrc.balls !== false,
      snow: nySrc.snow !== false,
    },
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : null,
  };
}

function readSiteEffects(): SiteEffectsConfig {
  try {
    const row = get('SELECT value, updatedAt FROM app_settings WHERE key = ?', [EFFECTS_KEY]);
    if (!row?.value) return { ...DEFAULT_EFFECTS_CONFIG };
    const parsed = JSON.parse(row.value);
    const cfg = normalizeEffectsConfig(parsed);
    if (!cfg.updatedAt && row.updatedAt) cfg.updatedAt = row.updatedAt;
    return cfg;
  } catch {
    return { ...DEFAULT_EFFECTS_CONFIG };
  }
}

function writeSiteEffects(cfg: SiteEffectsConfig): SiteEffectsConfig {
  const updatedAt = new Date().toISOString();
  const normalized: SiteEffectsConfig = { ...normalizeEffectsConfig(cfg), updatedAt };
  const value = JSON.stringify(normalized);
  run(
    `INSERT INTO app_settings (key, value, updatedAt) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = datetime('now')`,
    [EFFECTS_KEY, value],
  );
  return normalized;
}

function readMaintPages(): string[] {
  const row = get('SELECT value FROM app_settings WHERE key = ?', [MAINT_KEY]);
  if (!row?.value) return [];
  try {
    const parsed = JSON.parse(row.value);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeMaintPages(pages: string[]): void {
  const value = JSON.stringify(pages);
  run(
    `INSERT INTO app_settings (key, value, updatedAt) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = datetime('now')`,
    [MAINT_KEY, value],
  );
}

// Public: which pages are under maintenance
router.get('/maintenance', (req, res) => {
  res.json({ success: true, data: { pages: readMaintPages() } });
});

// Public: active global visual effects across the site
router.get('/effects', (_req, res) => {
  res.json({ success: true, data: readSiteEffects() });
});

// All other routes require auth
router.use(authenticateToken);

// Save global visual effects (super_admin only) + realtime broadcast via Socket.IO
router.post('/effects', requireRole('super_admin'), (req: AuthRequest, res: Response) => {
  const body = req.body as Partial<SiteEffectsConfig> | undefined;
  const hasEffectsArray = Array.isArray(body?.effects);
  const hasLegacyEffect = body && typeof body === 'object' && typeof body.effect === 'string';
  if (!body || typeof body !== 'object' || (!hasEffectsArray && !hasLegacyEffect)) {
    return res.status(400).json({
      success: false,
      error: `Укажите массив effects или поле effect. Допустимо: ${VALID_EFFECTS.join(', ')}`,
    });
  }
  if (hasEffectsArray) {
    const bad = body.effects!.some((e) => !VALID_EFFECTS.includes(e as SiteEffectKind));
    if (bad) {
      return res.status(400).json({
        success: false,
        error: `Некорректный элемент в effects. Допустимо: ${ACTIVE_EFFECTS.join(', ')}`,
      });
    }
  } else if (!VALID_EFFECTS.includes(body.effect as SiteEffectKind)) {
    return res.status(400).json({
      success: false,
      error: `Некорректный тип эффекта. Допустимо: ${VALID_EFFECTS.join(', ')}`,
    });
  }
  const saved = writeSiteEffects(normalizeEffectsConfig(body));
  logActivity({
    req,
    type: 'effects_updated',
    module: 'admin',
    description: saved.effects.length
      ? `Обновлены эффекты сайта: ${saved.effects.join(', ')}`
      : 'Отключены все эффекты сайта',
  });
  const io = req.app.get('io');
  if (io) {
    io.emit('site:effects', saved);
  }
  res.json({ success: true, data: saved });
});

// Save maintenance pages (replace list)
router.post('/maintenance', requireRole('super_admin'), (req: AuthRequest, res: Response) => {
  const body = req.body as { pages?: unknown };
  const pages = Array.isArray(body?.pages)
    ? body.pages.filter((x): x is string => typeof x === 'string' && x.startsWith('/'))
    : null;
  if (!pages) {
    return res.status(400).json({ success: false, error: 'Нужен массив pages' });
  }
  writeMaintPages([...new Set(pages)]);
  const updated = readMaintPages();
  logActivity({
    req,
    type: 'maintenance_updated',
    module: 'admin',
    description: updated.length ? `Включено ТО на страницах (${updated.length})` : 'Техобслуживание отключено',
  });
  res.json({ success: true, data: { pages: updated } });
});

// Legacy toggle → flip *all* known UI pages as a kill-switch
router.post('/maintenance/toggle', requireRole('super_admin'), (req: AuthRequest, res: Response) => {
  const ALL = [
    '/', '/content', '/materials', '/analytics', '/qr', '/images', '/ideas', '/kanban',
    '/partners', '/vacations', '/inventory', '/events', '/projects', '/knowledge',
    '/ping', '/random', '/weather', '/image-converter', '/doc-converter', '/photo-collage',
    '/short-links', '/ai-chat', '/bg-remover', '/aurora', '/brandbank', '/registrations',
    '/widgets', '/lists', '/profile',
  ];
  const cur = readMaintPages();
  writeMaintPages(cur.length > 0 ? [] : ALL);
  const updated = readMaintPages();
  logActivity({
    req,
    type: 'maintenance_updated',
    module: 'admin',
    description: updated.length ? `Включено ТО на всех страницах (${updated.length})` : 'Техобслуживание отключено',
  });
  res.json({ success: true, data: { pages: updated } });
});

// ── Manual DB backup (stored on the server) ──────────────────
function ensureBackupDir(): string {
  if (!fs.existsSync(DB_BACKUP_DIR)) {
    fs.mkdirSync(DB_BACKUP_DIR, { recursive: true });
  }
  return DB_BACKUP_DIR;
}

function listBackupFiles() {
  const dir = ensureBackupDir();
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.db') && !f.endsWith('-wal') && !f.endsWith('-shm'))
    .map((f) => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, size: st.size, at: st.mtimeMs };
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, 30);
}

/** GET /api/dashboard/activity — full user activity log (super_admin only) */
router.get('/activity', requireRole('super_admin'), getActivityLog);

/** GET /api/dashboard/activity/export — CSV export of filtered activity log (super_admin only) */
router.get('/activity/export', requireRole('super_admin'), exportActivityCsv);

/** GET /api/dashboard/backups — list server-side backups */
router.get('/backups', requireRole('super_admin'), asyncAuthHandler(async (_req: AuthRequest, res: Response) => {
  res.json({
    success: true,
    data: { dir: DB_BACKUP_DIR, files: listBackupFiles(), auto: getAutoBackupStatus() },
  });
}));

/** POST /api/dashboard/backups/auto/run — force today's auto-backup now (for tests) */
router.post('/backups/auto/run', requireRole('super_admin'), asyncAuthHandler(async (_req: AuthRequest, res: Response) => {
  const r = await runDailyBackup();
  res.json({ success: true, data: { created: r, auto: getAutoBackupStatus(), files: listBackupFiles() } });
}));

/** POST /api/dashboard/backups — create a new backup on the server */
router.post('/backups', requireRole('super_admin'), asyncAuthHandler(async (req: AuthRequest, res: Response) => {
  const dir = ensureBackupDir();
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const name = `nexus_manual_${ts}.db`;
  const dest = path.join(dir, name);
  await backupDatabase(dest);
  const st = fs.statSync(dest);
  // sanity: SQLite header
  const fd = fs.openSync(dest, 'r');
  const head = Buffer.alloc(16);
  fs.readSync(fd, head, 0, 16, 0);
  fs.closeSync(fd);
  if (!head.toString('utf8').startsWith('SQLite format')) {
    fs.unlinkSync(dest);
    throw new HttpError(500, 'Бэкап повреждён (нет SQLite-заголовка)');
  }
  logActivity({
    req,
    type: 'backup_created',
    module: 'admin',
    description: `Создан бэкап БД ${name}`,
  });
  res.json({
    success: true,
    data: { name, size: st.size, at: st.mtimeMs, dir, files: listBackupFiles() },
  });
}));

/** GET /api/dashboard/backups/:name — download */
router.get('/backups/:name', requireRole('super_admin'), (req: AuthRequest, res: Response) => {
  const name = path.basename(req.params.name); // no traversal
  if (!/^[\w.-]+\.db$/.test(name)) throw new HttpError(400, 'Некорректное имя файла');
  const file = path.join(DB_BACKUP_DIR, name);
  if (!fs.existsSync(file)) throw new HttpError(404, 'Бэкап не найден');
  res.download(file, name);
});

const startTime = Date.now();

router.get('/stats', (req: AuthRequest, res: Response) => {
  try {
    const totalUsers = get('SELECT COUNT(*) as count FROM users');
    const totalPosts = get('SELECT COUNT(*) as count FROM content_posts');
    const totalMaterials = get('SELECT COUNT(*) as count FROM materials');
    const publishedPosts = get("SELECT COUNT(*) as count FROM content_posts WHERE status = 'опубликован'");
    const scheduledPosts = get("SELECT COUNT(*) as count FROM content_posts WHERE status = 'запланирован'");

    const recentActivities = query(`
      SELECT a.*, u.fullName as userName, u.avatar as userAvatar
      FROM activities a
      LEFT JOIN users u ON a.userId = u.id
      WHERE a.type IN ('post_created', 'post_published', 'post_deleted')
      ORDER BY a.createdAt DESC
      LIMIT 10
    `);

    res.json({
      success: true,
      data: {
        totalUsers: totalUsers?.count || 0,
        totalPosts: totalPosts?.count || 0,
        totalMaterials: totalMaterials?.count || 0,
        publishedPosts: publishedPosts?.count || 0,
        scheduledPosts: scheduledPosts?.count || 0,
        recentActivities,
      },
    });
  } catch (error) {
    console.error('GetDashboardStats error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
});

// Analytics — posts by day (last 7 days)
router.get('/analytics/posts-by-day', (req: AuthRequest, res: Response) => {
  try {
    const rows = query(`
      SELECT DATE(createdAt) as date, COUNT(*) as count
      FROM content_posts
      WHERE createdAt >= datetime('now', '-7 days')
      GROUP BY DATE(createdAt)
      ORDER BY date ASC
    `);
    // Fill in missing days
    const days: { date: string; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const found = rows.find((r: any) => r.date === dateStr);
      days.push({ date: dateStr, count: found?.count || 0 });
    }
    res.json({ success: true, data: days });
  } catch (error) {
    console.error('PostsByDay error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
});

// Analytics — posts by platform (one post may carry several platform tags)
router.get('/analytics/by-platform', (req: AuthRequest, res: Response) => {
  try {
    const rows = query(`SELECT platform, platforms FROM content_posts`);
    const counts: Record<string, number> = {};
    for (const row of rows) {
      let tags: string[] = [];
      if (row.platforms) {
        try {
          const arr = JSON.parse(row.platforms);
          if (Array.isArray(arr)) tags = arr.filter((p: unknown) => typeof p === 'string' && p);
        } catch { /* fallback */ }
      }
      if (tags.length === 0 && row.platform) tags = [row.platform];
      if (tags.length === 0) tags = ['telegram'];
      for (const t of new Set(tags)) {
        counts[t] = (counts[t] || 0) + 1;
      }
    }
    res.json({ success: true, data: Object.entries(counts).map(([platform, count]) => ({ platform, count })) });
  } catch (error) {
    console.error('ByPlatform error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
});

// Analytics — posts by status (valid content-plan statuses only)
const VALID_POST_STATUSES = [
  'черновик', 'запланирован', 'опубликован',
];

router.get('/analytics/by-status', (req: AuthRequest, res: Response) => {
  try {
    const placeholders = VALID_POST_STATUSES.map(() => '?').join(',');
    const rows = query(`
      SELECT status, COUNT(*) as count
      FROM content_posts
      WHERE status IN (${placeholders})
      GROUP BY status
    `, VALID_POST_STATUSES);
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('ByStatus error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
});

// Server health — super_admin only
router.get('/health', requireRole('super_admin'), (req: AuthRequest, res: Response) => {
  try {
    const uptimeMs = Date.now() - startTime;
    const uptimeSec = Math.floor(uptimeMs / 1000);
    const uptimeMin = Math.floor(uptimeSec / 60);
    const uptimeHrs = Math.floor(uptimeMin / 60);
    const uptimeDays = Math.floor(uptimeHrs / 24);

    const memUsage = process.memoryUsage();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();

    // DB size
    let dbSize = 0;
    try { dbSize = fs.statSync(DB_PATH).size; } catch {}

    // Uploads size
    let uploadsSize = 0;
    let uploadsCount = 0;
    try {
      const files = fs.readdirSync(UPLOADS_DIR);
      uploadsCount = files.length;
      uploadsSize = files.reduce((sum, f) => {
        try { return sum + fs.statSync(path.join(UPLOADS_DIR, f)).size; } catch { return sum; }
      }, 0);
    } catch {}

    // Table counts
    const tables = [
      'users', 'content_posts', 'materials', 'ideas', 'kanban_tasks',
      'partners', 'vacations', 'inventory', 'events', 'projects',
      'knowledge_base', 'brand_assets', 'chat_messages', 'chat_conversations',
      'registrations', 'surveys', 'quizzes', 'activities', 'user_sessions',
      'system_updates',
    ];
    const tableStats: Record<string, number> = {};
    for (const t of tables) {
      try { tableStats[t] = get(`SELECT COUNT(*) as count FROM ${t}`)?.count || 0; } catch { tableStats[t] = 0; }
    }

    res.json({
      success: true,
      data: {
        uptime: {
          ms: uptimeMs,
          formatted: `${uptimeDays}д ${uptimeHrs % 24}ч ${uptimeMin % 60}м ${uptimeSec % 60}с`,
        },
        memory: {
          rss: memUsage.rss,
          heapUsed: memUsage.heapUsed,
          heapTotal: memUsage.heapTotal,
          systemTotal: totalMem,
          systemFree: freeMem,
          systemUsed: totalMem - freeMem,
        },
        cpu: {
          model: os.cpus()[0]?.model || 'Unknown',
          cores: os.cpus().length,
          loadAvg: os.loadavg(),
        },
        database: {
          size: dbSize,
          tables: tableStats,
        },
        uploads: {
          count: uploadsCount,
          size: uploadsSize,
        },
        platform: {
          os: os.platform(),
          arch: os.arch(),
          hostname: os.hostname(),
          nodeVersion: process.version,
        },
      },
    });
  } catch (error) {
    console.error('GetHealth error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
});

// ── Team Pulse — who is online / recently active ──────────────────────
// Uses users.lastSeen (throttled to once/min by auth middleware).
// lastSeen is stored as UTC `datetime('now')` → consumers append 'Z' (chat does the same).
const ONLINE_WINDOW_MS = 5 * 60 * 1000;    // "сейчас онлайн"
const RECENT_WINDOW_MS = 60 * 60 * 1000;   // "активен за последний час"

router.get('/online', requireRole('super_admin'), (req: AuthRequest, res: Response) => {
  try {
    const now = Date.now();
    const rows = query<{
      id: string; username: string; fullName: string; avatar: string | null;
      position: string | null; role: string; roles: string | null; lastSeen: string;
    }>(`
      SELECT id, username, fullName, avatar, position, role, roles, lastSeen
      FROM users
      WHERE lastSeen IS NOT NULL AND lastSeen != ''
      ORDER BY lastSeen DESC
      LIMIT 300
    `);

    const online: any[] = [];
    const recent: any[] = [];
    for (const r of rows) {
      const ts = new Date(`${r.lastSeen.replace(' ', 'T')}Z`).getTime();
      if (!isFinite(ts)) continue;
      const entry = {
        id: r.id,
        fullName: r.fullName || r.username,
        avatar: r.avatar,
        position: r.position || '',
        role: r.role,
        lastSeen: r.lastSeen,
      };
      const diff = now - ts;
      if (diff <= ONLINE_WINDOW_MS) online.push(entry);
      else if (diff <= RECENT_WINDOW_MS) recent.push(entry);
    }

    const totalUsers = get('SELECT COUNT(*) as count FROM users')?.count || 0;
    res.json({ success: true, data: { online, recent, totalUsers, checkedAt: now } });
  } catch (error) {
    console.error('GetOnline error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
});

export default router;
