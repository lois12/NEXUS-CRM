import express from 'express';
import cors from 'cors';
import path from 'path';
import http from 'http';
import jwt from 'jsonwebtoken';
import './config';
import { JWT_SECRET } from './config';
import { Server as SocketIOServer } from 'socket.io';
import { initDatabase, get } from './db/database';
import { initializeDatabase } from './db/init';
import { runMigrations } from './db/migrator';
import { startAutoBackup } from './services/autoBackup';
import { PROJECT_ROOT, SERVER_DIR, CLIENT_DIST, UPLOADS_DIR, MODELS_DIR } from './paths';
import authRoutes from './routes/auth';
import usersRoutes from './routes/users';
import contentRoutes from './routes/content';
import materialsRoutes from './routes/materials';
import dashboardRoutes from './routes/dashboard';
import sessionsRoutes from './routes/sessions';
import ideasRoutes from './routes/ideas';
import kanbanRoutes from './routes/kanban';
import partnersRoutes from './routes/partners';
import vacationsRoutes from './routes/vacations';
import inventoryRoutes from './routes/inventory';
import eventsRoutes from './routes/events';
import projectsRoutes from './routes/projects';
import knowledgeRoutes from './routes/knowledge';
import brandRoutes from './routes/brand';
import notificationsRoutes from './routes/notifications';
import feedbackRoutes from './routes/feedback';
import rolesRoutes from './routes/roles';
import pdRequestRoutes from './routes/pdRequest';
import quizRoutes, { publicRouter as publicQuizRouter } from './routes/quizzes';
import chatRoutes from './routes/chat';
import imageGenRoutes from './routes/imageGen';
import aiChatRoutes from './routes/aiChat';
import searchRoutes from './routes/search';
import listsRoutes, { publicRouter as publicListsRouter } from './routes/lists';
import converterRoutes from './routes/converter';
import linksRoutes from './routes/links';
import collageRoutes from './routes/collage';
import surveyRoutes, { publicRouter as publicSurveyRouter } from './routes/surveys';
import { redirectLink } from './controllers/shortLinkController';
import qrAuthRoutes from './routes/qrAuth';
import pushRoutes from './routes/push';
import { publicRegRouter, registrationAuthRouter } from './routes/registrations';
import { publicWidgetRouter, widgetAuthRouter } from './routes/widgets';
import ny2027Routes, { publicRouter as publicNy2027Router } from './routes/ny2027';
import systemUpdatesRoutes from './routes/systemUpdates';
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { errorHandler } from './middleware/errorHandler';
import { activityAutoLogMiddleware } from './utils/activityLogger';
import {
  DecodedJwtPayload,
  validateSessionToken,
  hashToken,
  setSessionSocketBridge,
} from './utils/sessionTracker';
import { setAdminLiveBridge } from './utils/adminLive';

const app = express();
app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));
const PORT: number = Number(process.env.PORT) || 8080;

// Middleware
// CORS: ALLOWED_ORIGIN — разрешённые домены (можно несколько через запятую).
// Игровой контент (/mandarins.js, картинки, /api/ny2027/*) публичный: он
// встраивается на сторонние сайты (Тильда), поэтому доступен с любых origin —
// иначе Chrome блокирует загрузку (ORB) и приватные запросы формы.
const allowedOrigins = (process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const isPublicGameAsset = (p: string): boolean =>
  p === '/mandarins.js' ||
  p === '/mandarins-bag.png' ||
  p === '/ny2027-pages.json' ||
  p.startsWith('/api/ny2027/');

const isPublicFormApi = (p: string): boolean =>
  p.startsWith('/api/reg/') ||
  p.startsWith('/api/surveys/public/') ||
  p.startsWith('/api/quizzes/public/');

const isEmbeddablePage = (p: string): boolean =>
  p.startsWith('/reg/') ||
  p.startsWith('/embed/reg/') ||
  p.startsWith('/opros/') ||
  p.startsWith('/survey/') ||
  p.startsWith('/embed/opros/') ||
  p.startsWith('/quiz/') ||
  p.startsWith('/kviz/') ||
  p.startsWith('/embed/quiz/');

app.use((req, res, next) => {
  const p = req.path || '';
  if (isPublicGameAsset(p) || isPublicFormApi(p)) {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  }
  if (isEmbeddablePage(p)) {
    res.removeHeader('X-Frame-Options');
    res.setHeader('Content-Security-Policy', 'frame-ancestors *');
  }
  next();
});

app.use(cors((req, callback) => {
  const origin = req.headers.origin;
  const path = req.path || '';
  if (isPublicGameAsset(path) || isPublicFormApi(path)) {
    callback(null, {
      origin: '*',
      credentials: false,
      methods: ['GET', 'HEAD', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    });
    return;
  }
  const allowed = !origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin);
  callback(null, {
    origin: allowed ? (origin || true) : false,
    credentials: true,
  });
}));
app.use('/api/collage', express.json({ limit: '25mb' }));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Swagger API docs
const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'NEXUS CRM API',
      version: '2.12.0',
      description: 'API для CRM системы NEXUS',
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: [path.join(SERVER_DIR, 'routes', '*.ts'), path.join(SERVER_DIR, 'controllers', '*.ts')],
});
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, { customCss: '.swagger-ui .topbar { display: none }', customSiteTitle: 'NEXUS CRM API' }));
app.get('/api/docs.json', (req, res) => res.json(swaggerSpec));

// Static files for uploads (cache 1 day)
// Security headers: nosniff stops browsers from MIME-sniffing uploaded files
// into executable content (stored XSS mitigation — combined with server-side
// extension allowlist in upload.ts)
app.use('/uploads', (req, res, next) => {
  const rawPath = (req.path || '').replace(/\\/g, '/');
  let decodedPath = rawPath;
  try { decodedPath = decodeURIComponent(rawPath); } catch { /* keep raw */ }
  const normalized = path.posix.normalize(decodedPath.replace(/\\/g, '/')).toLowerCase();
  if (normalized === '/conv' || normalized.startsWith('/conv/')) {
    return res.status(403).json({ success: false, error: 'Доступ запрещён' });
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Allow Chrome's built-in PDF plugin in iframes while keeping strict sandbox for everything else
  if (req.path.toLowerCase().endsWith('.pdf')) {
    res.setHeader('Content-Security-Policy', "default-src 'none'");
  } else {
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  }
  next();
}, express.static(UPLOADS_DIR, { maxAge: '1d', etag: true }));
// Missing /uploads/* must return 404, never fall through to SPA index.html
app.use('/uploads', (_req, res) => {
  res.status(404).send('File not found');
});

// Serve frontend in production (cache hashed assets aggressively, no cache for HTML)
app.use(express.static(CLIENT_DIST, {
  maxAge: '7d',
  etag: true,
  index: 'index.html',
  setHeaders: (res, filePath) => {
    // HTML и игровой скрипт — всегда свежие (мандарины обновляются сразу после деплоя)
    if (filePath.endsWith('.html') || filePath.endsWith('mandarins.js')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
    // ES-модули (например, ort-wasm-simd-threaded.mjs) требуют корректного JS MIME-типа
    if (filePath.endsWith('.mjs')) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    }
  },
}));

// Serve ML models (cache 30 days — large files)
app.use('/models', express.static(MODELS_DIR, { maxAge: '30d', etag: true }));
// Missing /models/* must return 404, never fall through to SPA index.html (which breaks ONNX parsing)
app.use('/models', (_req, res) => {
  res.status(404).json({ error: 'Model not found' });
});

// Auto-log any authenticated write actions across /api/* that don't have an explicit detailed log
app.use('/api', activityAutoLogMiddleware);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/content', contentRoutes);
app.use('/api/materials', materialsRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/sessions', sessionsRoutes);
app.use('/api/ideas', ideasRoutes);
app.use('/api/kanban', kanbanRoutes);
app.use('/api/partners', partnersRoutes);
app.use('/api/vacations', vacationsRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/events', eventsRoutes);
app.use('/api/projects', projectsRoutes);
app.use('/api/knowledge', knowledgeRoutes);
app.use('/api/brand', brandRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/roles', rolesRoutes);
app.use('/api/pd-request', pdRequestRoutes);
app.use('/api', publicQuizRouter);
app.use('/api/quizzes', quizRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api', imageGenRoutes);
app.use('/api', aiChatRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/qr-auth', qrAuthRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/registrations', registrationAuthRouter);
app.use('/api', publicRegRouter);
app.use('/api/widgets', widgetAuthRouter);
app.use('/api', publicWidgetRouter);
app.use('/api', publicListsRouter);
app.use('/api/lists', listsRoutes);
app.use('/api/converter', converterRoutes);
app.use('/api/links', linksRoutes);
app.use('/api/collage', collageRoutes);
app.use('/api', publicSurveyRouter);
app.use('/api/surveys', surveyRoutes);
app.use('/api', publicNy2027Router);
app.use('/api', ny2027Routes);
app.use('/api/system-updates', systemUpdatesRoutes);

// Public short-link redirect (no auth — anyone with the link opens it)
app.get('/s/:code', redirectLink);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// OG meta tags for public widgets — serve dynamic HTML to crawlers/bots
app.get('/w/:slug', (req, res) => {
  const ua = (req.headers['user-agent'] || '').toLowerCase();
  const isBot = ua.includes('bot') || ua.includes('crawler') || ua.includes('spider') ||
    ua.includes('telegrambot') || ua.includes('vkshare') || ua.includes('whatsapp') ||
    ua.includes('slackbot') || ua.includes('discordbot') || ua.includes('preview');

  if (!isBot) {
    // Regular user — serve SPA
    return res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  }

  function escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Bot — serve HTML with OG tags
  try {
    // get is already imported at the top of the file
    const widget = get<{ title?: string; description?: string; imageUrl?: string; password?: string | null }>(
      'SELECT title, description, imageUrl, password FROM widgets WHERE publicSlug = ? AND isPublic = 1',
      [req.params.slug],
    );
    if (!widget || (typeof widget.password === 'string' && widget.password.trim().length > 0)) {
      return res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    }

    const title = escapeHtml(widget.title || 'NEXUS Виджет');
    const description = escapeHtml(widget.description || '');
    const rawImg = typeof widget.imageUrl === 'string' ? widget.imageUrl.trim() : '';
    const imageUrl = rawImg
      ? (/^https?:\/\//i.test(rawImg)
        ? escapeHtml(rawImg)
        : `https://nexus-liberty.online${escapeHtml(rawImg.startsWith('/') ? rawImg : `/${rawImg}`)}`)
      : '';

    res.send(`<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${description}" />
  ${imageUrl ? `<meta property="og:image" content="${imageUrl}" />` : ''}
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://nexus-liberty.online/w/${escapeHtml(req.params.slug)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${title}" />
  <meta name="twitter:description" content="${description}" />
  ${imageUrl ? `<meta name="twitter:image" content="${imageUrl}" />` : ''}
  <title>${title} — NEXUS</title>
  <meta http-equiv="refresh" content="0;url=/w/${escapeHtml(req.params.slug)}" />
</head>
<body></body>
</html>`);
  } catch (e) {
    console.error('OG handler error:', e);
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  }
});

// Embeddable public form routes (/reg/:slug, /opros/:slug, /quiz/:slug) — allow iframe embedding on external sites
app.get(['/reg/:slug', '/embed/reg/:slug', '/opros/:slug', '/survey/:slug', '/embed/opros/:slug', '/quiz/:slug', '/kviz/:slug', '/embed/quiz/:slug'], (_req, res) => {
  res.removeHeader('X-Frame-Options');
  res.setHeader('Content-Security-Policy', 'frame-ancestors *');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(path.join(CLIENT_DIST, 'index.html'));
});

// SPA fallback
app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'Not found' });
  }
  res.sendFile(path.join(CLIENT_DIST, 'index.html'));
});

// Global error handler — must be last
app.use(errorHandler);

// Initialize database and start server
async function start() {
  try {
    initDatabase();
    initializeDatabase();
    runMigrations();
    startAutoBackup(); // daily 09:00 server-local DB backup

    const server = http.createServer(app);

    // Socket.IO with auth
    const io = new SocketIOServer(server, {
      cors: { origin: allowedOrigins.length > 0 ? allowedOrigins : true, methods: ['GET', 'POST'] },
    });

    // Socket.IO JWT authentication middleware (also verifies session revocation)
    io.use((socket, next) => {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Authentication required'));
      try {
        const decoded = jwt.verify(token, JWT_SECRET) as DecodedJwtPayload;
        const sessionCheck = validateSessionToken(decoded, token);
        if (!sessionCheck.valid) {
          return next(new Error(sessionCheck.reason || 'Session revoked'));
        }
        if (sessionCheck.role) {
          decoded.role = sessionCheck.role;
          decoded.roles = (sessionCheck.roles && sessionCheck.roles.length > 0)
            ? sessionCheck.roles
            : [sessionCheck.role];
        }
        (socket as any).user = decoded;
        (socket as any).sessionId = sessionCheck.sessionId || decoded.sid || null;
        (socket as any).tokenHash = hashToken(token);
        next();
      } catch {
        next(new Error('Invalid token'));
      }
    });

    const onlineUsers = new Map<string, string>();

    const getOnlineUserIds = () => Array.from(new Set(onlineUsers.values()));

    // Real-time live feed strictly for super_admin sockets
    setAdminLiveBridge(
      (event, payload) => {
        io.to('admin:live').emit(event, payload);
      },
      getOnlineUserIds,
    );

    // Immediate Socket.IO disconnect & notification when admin revokes a session
    setSessionSocketBridge({
      disconnectSession(sessionId, userId, reason, tokenHash) {
        if (sessionId) {
          io.to(`session:${sessionId}`).emit('session:revoked', { sessionId, reason });
        }
        for (const [, s] of io.sockets.sockets) {
          const matchSid = sessionId && (s as any).sessionId === sessionId;
          const matchTok = tokenHash && (s as any).tokenHash === tokenHash;
          if (matchSid || matchTok) {
            s.emit('session:revoked', { sessionId, reason });
            s.disconnect(true);
          }
        }
      },
      disconnectUser(userId, reason, exceptSessionId, exceptTokenHash) {
        for (const [, s] of io.sockets.sockets) {
          if ((s as any).user?.id !== userId) continue;
          if (exceptSessionId && (s as any).sessionId === exceptSessionId) continue;
          if (exceptTokenHash && (s as any).tokenHash === exceptTokenHash) continue;
          s.emit('session:revoked', { reason });
          s.disconnect(true);
        }
      },
    });

    io.on('connection', (socket) => {
      const user = (socket as any).user;
      const sessionId = (socket as any).sessionId;
      if (!user) { socket.disconnect(); return; }

      // Use authenticated user ID instead of client-supplied
      onlineUsers.set(socket.id, user.id);
      socket.join(`user:${user.id}`);
      if (sessionId) {
        socket.join(`session:${sessionId}`);
      }
      const callerRoles: string[] = Array.isArray(user.roles) ? user.roles : [user.role];
      if (user.role === 'super_admin' || callerRoles.includes('super_admin')) {
        socket.join('admin:live');
      }
      io.emit('users:online', getOnlineUserIds());

      socket.on('chat:join', (conversationId: string) => {
        // General chat — any authenticated user can join
        if (conversationId === 'general') { socket.join('conv:general'); return; }
        // Verify membership before joining room
        const conv = get('SELECT * FROM chat_conversations WHERE id = ?', [conversationId]);
        if (!conv) return;
        const isMember = conv.user1Id === user.id || conv.user2Id === user.id ||
          (conv.type === 'group' && !!get('SELECT 1 FROM chat_group_members WHERE conversationId = ? AND userId = ?', [conversationId, user.id]));
        if (isMember) socket.join(`conv:${conversationId}`);
      });

      socket.on('chat:leave', (conversationId: string) => {
        socket.leave(`conv:${conversationId}`);
      });

      socket.on('disconnect', () => {
        onlineUsers.delete(socket.id);
        io.emit('users:online', getOnlineUserIds());
      });
    });

    app.set('io', io);

    server.listen(PORT, '0.0.0.0', () => {
      console.log(`NEXUS CRM on http://0.0.0.0:${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

start();

export default app;
