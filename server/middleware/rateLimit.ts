import { Request, Response, NextFunction } from 'express';

interface RateLimitEntry {
  count: number;
  firstAttempt: number;
  blockedUntil: number | null;
}

const attempts = new Map<string, RateLimitEntry>();

const MAX_ATTEMPTS = 10;
const WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const BLOCK_MS = 10 * 60 * 1000;  // 10 minutes

// Cleanup old entries every 5 minutes, cap at 10000 entries
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of attempts) {
    if (now - entry.firstAttempt > WINDOW_MS && (!entry.blockedUntil || now > entry.blockedUntil)) {
      attempts.delete(key);
    }
  }
  // Hard cap: if still too many, delete oldest
  if (attempts.size > 10000) {
    const entries = [...attempts.entries()].sort((a, b) => a[1].firstAttempt - b[1].firstAttempt);
    for (let i = 0; i < entries.length - 5000; i++) attempts.delete(entries[i][0]);
  }
}, 5 * 60 * 1000);

export function rateLimitAuth(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();

  let entry = attempts.get(ip);

  // If blocked, check if block expired
  if (entry?.blockedUntil && now < entry.blockedUntil) {
    const remainingSec = Math.ceil((entry.blockedUntil - now) / 1000);
    const remainingMin = Math.ceil(remainingSec / 60);
    return res.status(429).json({
      success: false,
      error: `Слишком много попыток. Попробуйте через ${remainingMin} мин.`,
      retryAfter: remainingSec,
    });
  }

  // If window expired or block expired, reset
  if (!entry || (now - entry.firstAttempt > WINDOW_MS)) {
    entry = { count: 0, firstAttempt: now, blockedUntil: null };
    attempts.set(ip, entry);
  }

  // Clear block if expired
  if (entry.blockedUntil && now >= entry.blockedUntil) {
    entry.count = 0;
    entry.firstAttempt = now;
    entry.blockedUntil = null;
  }

  next();
}

export function recordFailedAttempt(ip: string) {
  const now = Date.now();
  let entry = attempts.get(ip);

  if (!entry || (now - entry.firstAttempt > WINDOW_MS)) {
    entry = { count: 1, firstAttempt: now, blockedUntil: null };
    attempts.set(ip, entry);
    return;
  }

  entry.count++;

  if (entry.count >= MAX_ATTEMPTS) {
    entry.blockedUntil = now + BLOCK_MS;
  }
}

export function recordSuccessfulLogin(ip: string) {
  attempts.delete(ip);
}

// ── Registration rate limit: 5 per IP per hour ──

const regAttempts = new Map<string, { count: number; windowStart: number }>();
const REG_MAX = 5;
const REG_WINDOW = 60 * 60 * 1000; // 1 hour

function sweepWindowMap(
  map: Map<string, { count: number; windowStart: number }>,
  windowMs: number,
  hardCap = 10000,
) {
  const now = Date.now();
  for (const [key, entry] of map) {
    if (now - entry.windowStart > windowMs) map.delete(key);
  }
  if (map.size > hardCap) {
    const entries = [...map.entries()].sort((a, b) => a[1].windowStart - b[1].windowStart);
    for (let i = 0; i < entries.length - Math.floor(hardCap / 2); i++) map.delete(entries[i][0]);
  }
}

setInterval(() => {
  sweepWindowMap(regAttempts, REG_WINDOW);
  sweepWindowMap(submitAttempts, SUBMIT_WINDOW);
  sweepWindowMap(checkinAttempts, CHECKIN_WINDOW);
  sweepWindowMap(controlAuthAttempts, CONTROL_AUTH_WINDOW);
  sweepWindowMap(pdRequestAttempts, PD_REQ_WINDOW);
}, 5 * 60 * 1000);

function checkWindowLimit(
  map: Map<string, { count: number; windowStart: number }>,
  key: string,
  max: number,
  windowMs: number,
): { limited: boolean; retryMin: number } {
  const now = Date.now();
  let entry = map.get(key);
  if (!entry || (now - entry.windowStart > windowMs)) {
    entry = { count: 0, windowStart: now };
    map.set(key, entry);
  }
  if (entry.count >= max) {
    const retryMin = Math.max(1, Math.ceil((windowMs - (now - entry.windowStart)) / 60000));
    return { limited: true, retryMin };
  }
  entry.count++;
  return { limited: false, retryMin: 0 };
}

export function rateLimitRegistration(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const { limited, retryMin } = checkWindowLimit(regAttempts, ip, REG_MAX, REG_WINDOW);
  if (limited) {
    return res.status(429).json({
      success: false,
      error: `Слишком много регистраций. Попробуйте через ${retryMin} мин.`,
    });
  }
  next();
}

// ── Submit contest result: 60 attempts per IP per hour ──
// (один IP = один Wi-Fi мероприятия; телефон и так уникален, лимит — страховка от мусора)

const submitAttempts = new Map<string, { count: number; windowStart: number }>();
const SUBMIT_MAX = 60;
const SUBMIT_WINDOW = 60 * 60 * 1000; // 1 hour

export function rateLimitSubmit(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const { limited, retryMin } = checkWindowLimit(submitAttempts, ip, SUBMIT_MAX, SUBMIT_WINDOW);
  if (limited) {
    return res.status(429).json({
      success: false,
      error: `Слишком много отправок с одного адреса. Попробуйте через ${retryMin} мин.`,
    });
  }
  next();
}

// ── Checkin rate limit: 20 attempts per IP per 10 minutes ──

const checkinAttempts = new Map<string, { count: number; windowStart: number }>();
const CHECKIN_MAX = 20;
const CHECKIN_WINDOW = 10 * 60 * 1000; // 10 minutes

export function rateLimitCheckin(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const { limited, retryMin } = checkWindowLimit(checkinAttempts, ip, CHECKIN_MAX, CHECKIN_WINDOW);
  if (limited) {
    return res.status(429).json({
      success: false,
      error: `Слишком много попыток. Попробуйте через ${retryMin} мин.`,
    });
  }
  next();
}

// ── Control password auth rate limit: 10 attempts per IP per 15 minutes ──

const controlAuthAttempts = new Map<string, { count: number; windowStart: number }>();
const CONTROL_AUTH_MAX = 10;
const CONTROL_AUTH_WINDOW = 15 * 60 * 1000;

export function rateLimitControlAuth(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const { limited, retryMin } = checkWindowLimit(controlAuthAttempts, ip, CONTROL_AUTH_MAX, CONTROL_AUTH_WINDOW);
  if (limited) {
    return res.status(429).json({
      success: false,
      error: `Слишком много попыток ввода пароля. Попробуйте через ${retryMin} мин.`,
    });
  }
  next();
}

// ── Public PD request rate limit: 5 per IP per hour ──

const pdRequestAttempts = new Map<string, { count: number; windowStart: number }>();
const PD_REQ_MAX = 5;
const PD_REQ_WINDOW = 60 * 60 * 1000;

export function rateLimitPdRequest(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const { limited, retryMin } = checkWindowLimit(pdRequestAttempts, ip, PD_REQ_MAX, PD_REQ_WINDOW);
  if (limited) {
    return res.status(429).json({
      success: false,
      error: `Слишком много обращений. Попробуйте через ${retryMin} мин.`,
    });
  }
  next();
}
