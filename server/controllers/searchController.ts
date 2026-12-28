import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { query } from '../db/database';
import { userRoles } from '../middleware/permissions';

interface SearchResult {
  id: string;
  title: string;
  subtitle: string;
  type: string;
  link: string;
  avatar: string;
  score: number;
}

const ALL_ROLES = [
  'super_admin',
  'руководитель',
  'информационный',
  'туризм',
  'редактор',
  'smm',
  'документовед',
  'мол',
];

const WRITE_ROLES = [
  'super_admin',
  'руководитель',
  'информационный',
  'туризм',
  'редактор',
  'smm',
  'документовед',
];

const INVENTORY_ROLES = ['super_admin', 'руководитель', 'мол'];

function hasRole(req: AuthRequest, ...roles: string[]): boolean {
  if (!req.user) return false;
  const rs = userRoles(req);
  return roles.some((r) => rs.includes(r));
}

/** Split query into lowercase word tokens, stripping trailing punctuation (e.g. "пять этносв.." -> ["пять", "этносв"]) */
function tokenize(raw: string): { phrase: string; tokens: string[] } {
  const phrase = raw.trim().toLowerCase().replace(/[.,;:!?]+$/g, '').trim();
  const tokens = phrase
    .split(/[\s,;:!?]+/)
    .map((t) => t.replace(/^-+|-+$/g, '').trim())
    .filter(Boolean);
  return { phrase, tokens };
}

/** Fast Damerau-Levenshtein distance capped at maxDist (returns maxDist+1 if further apart) */
function damerauLevenshteinBounded(a: string, b: string, maxDist: number): number {
  if (a === b) return 0;
  const al = a.length;
  const bl = b.length;
  if (Math.abs(al - bl) > maxDist) return maxDist + 1;
  const prevPrev: number[] = new Array(bl + 1);
  let prev: number[] = new Array(bl + 1);
  let curr: number[] = new Array(bl + 1);
  for (let j = 0; j <= bl; j++) prev[j] = j;

  for (let i = 1; i <= al; i++) {
    curr[0] = i;
    let rowMin = i;
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        prev[j] + 1,      // deletion
        curr[j - 1] + 1,  // insertion
        prev[j - 1] + cost // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, prevPrev[j - 2] + 1); // transposition
      }
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j <= bl; j++) {
      prevPrev[j] = prev[j];
      prev[j] = curr[j];
    }
  }
  return prev[bl];
}

/**
 * Check whether a single query token matches text:
 * 1) exact substring inside text
 * 2) prefix / stem match against any word in text (handles Russian declensions: "пять"~"пяти", "этнос"~"этносов")
 * 3) fuzzy match (Damerau-Levenshtein <= 1) for tokens >= 4 chars (handles typos: "этносв" -> "этносов", "проэкт" -> "проект")
 * Returns: 2 = exact substring, 1 = prefix/fuzzy word match, 0 = no match
 */
function tokenMatchesText(lowText: string, words: string[], token: string): number {
  if (!token) return 2;
  if (lowText.includes(token)) return 2;
  if (token.length < 3) return 0;

  const stemLen = token.length >= 4 ? 3 : token.length;
  for (const w of words) {
    if (!w) continue;
    // Prefix match in either direction
    if (w.startsWith(token) || (w.length >= 4 && token.startsWith(w))) {
      return 1;
    }
    // Short Russian stem match for 4-letter words (e.g. "пять" <-> "пяти", "город" <-> "города")
    if (token.length === 4 && w.length >= 4 && token.slice(0, stemLen) === w.slice(0, stemLen)) {
      return 1;
    }
    // Fuzzy match (1 edit: omission/insertion/substitution/transposition) for tokens >= 4 chars
    if (token.length >= 4 && w.length >= 4 && damerauLevenshteinBounded(token, w, 1) <= 1) {
      return 1;
    }
  }
  return 0;
}

/**
 * Match text against query tokens:
 * - exact phrase match scores highest
 * - all tokens present (substring, prefix, or 1-edit fuzzy for >=5 chars) in any order
 * - returns 0 if not matched
 */
function scoreMatch(text: string | null | undefined, phrase: string, tokens: string[], titleBonus = 0): number {
  if (!text) return 0;
  const low = String(text).toLowerCase();
  if (!low) return 0;

  if (low === phrase) return 120 + titleBonus;
  if (low.includes(phrase)) return 80 + titleBonus;

  if (tokens.length === 0) return 0;
  const words = low.split(/[^a-zа-яё0-9_-]+/i).filter(Boolean);
  let exactCount = 0;
  let fuzzyCount = 0;

  for (const t of tokens) {
    const m = tokenMatchesText(low, words, t);
    if (m === 0) return 0;
    if (m === 2) exactCount++;
    else fuzzyCount++;
  }

  const base = fuzzyCount === 0 ? 45 : 32;
  const pos = low.indexOf(tokens[0]);
  const posBonus = pos === 0 ? 16 : pos > 0 && pos < 20 ? 8 : 0;
  return base + exactCount * 4 + posBonus + titleBonus;
}

/** Compute combined relevance across primary title & secondary fields */
function scoreFields(
  fields: Array<{ value: string | null | undefined; weight: number }>,
  phrase: string,
  tokens: string[]
): number {
  let best = 0;
  for (const f of fields) {
    const s = scoreMatch(f.value, phrase, tokens, f.weight);
    if (s > best) best = s;
  }
  return best;
}

/** Вырезаем HTML-теги: сниппеты должны быть текстом, а не «tml&gt;» */
function stripHtml(s: string | null | undefined): string {
  return String(s || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function findSnippet(text: string | null | undefined, phrase: string, tokens: string[], ctxLen = 55): string {
  if (!text) return '';
  const plain = stripHtml(text);
  if (!plain) return '';
  const low = plain.toLowerCase();
  let idx = low.indexOf(phrase);
  let matchLen = phrase.length;
  if (idx === -1) {
    for (const t of tokens) {
      const p = low.indexOf(t);
      if (p !== -1 && (idx === -1 || p < idx)) {
        idx = p;
        matchLen = t.length;
      }
    }
  }
  if (idx === -1) return '';
  const start = Math.max(0, idx - ctxLen);
  const end = Math.min(plain.length, idx + matchLen + ctxLen);
  let snippet = plain.slice(start, end).replace(/\n/g, ' ').trim();
  if (start > 0) snippet = '...' + snippet;
  if (end < plain.length) snippet = snippet + '...';
  return snippet;
}

/** Run a single section search isolated so one missing column/table never breaks global search */
function safeSection(label: string, fn: () => SearchResult[]): SearchResult[] {
  try {
    return fn();
  } catch (err) {
    console.warn(`[Search] section "${label}" skipped:`, err);
    return [];
  }
}

export function searchAll(req: AuthRequest, res: Response) {
  const rawQ = String(req.query.q || '').trim();
  if (!rawQ || rawQ.length < 2) {
    return res.json({ success: true, data: [] });
  }

  const { phrase, tokens } = tokenize(rawQ);
  if (tokens.length === 0) {
    return res.json({ success: true, data: [] });
  }

  const perSectionLimit = 6;
  const sections: SearchResult[][] = [];

  // 1. Projects (title, description, responsiblePerson, project documents & links)
  if (hasRole(req, ...ALL_ROLES)) {
    const projHits = safeSection('projects', () => {
      const rows = query(`SELECT id, title, description, status, responsiblePerson FROM projects`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const plainDesc = stripHtml(r.description);
        const sc = scoreFields(
          [
            { value: r.title, weight: 30 },
            { value: plainDesc, weight: 10 },
            { value: r.responsiblePerson, weight: 8 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          const titleScore = scoreMatch(r.title, phrase, tokens, 30);
          const sub =
            titleScore >= sc
              ? r.responsiblePerson || r.status || ''
              : findSnippet(plainDesc || r.responsiblePerson, phrase, tokens) || r.status || '';
          hits.push({
            id: r.id,
            title: r.title || 'Без названия',
            subtitle: sub,
            type: 'project',
            link: `/projects?q=${encodeURIComponent(r.title || phrase)}`,
            avatar: '',
            score: sc + 15,
          });
        }
      }

      // Also match project document filenames & project link titles
      try {
        const docs = query(`
          SELECT pd.projectId, pd.fileName, p.title AS projectTitle
          FROM project_documents pd
          JOIN projects p ON p.id = pd.projectId
        `);
        for (const d of docs) {
          const sc = scoreMatch(d.fileName, phrase, tokens, 14);
          if (sc > 0 && !hits.some((h) => h.id === d.projectId)) {
            hits.push({
              id: `${d.projectId}-doc`,
              title: d.fileName,
              subtitle: `Проект: ${d.projectTitle || ''}`,
              type: 'project',
              link: `/projects?q=${encodeURIComponent(d.projectTitle || '')}`,
              avatar: '',
              score: sc + 6,
            });
          }
        }
      } catch { /* optional table */ }

      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (projHits.length) sections.push(projHits);
  }

  // 2. Events (Мероприятия)
  if (hasRole(req, ...ALL_ROLES)) {
    const evHits = safeSection('events', () => {
      const rows = query(`SELECT id, title, date, status, location, description, responsiblePerson FROM events`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const plainDesc = stripHtml(r.description);
        const sc = scoreFields(
          [
            { value: r.title, weight: 28 },
            { value: r.location, weight: 14 },
            { value: plainDesc, weight: 8 },
            { value: r.responsiblePerson, weight: 8 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          const sub = r.location || r.date || r.status || findSnippet(plainDesc, phrase, tokens) || '';
          hits.push({
            id: r.id,
            title: r.title || 'Без названия',
            subtitle: sub,
            type: 'event',
            link: `/events`,
            avatar: '',
            score: sc + 12,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (evHits.length) sections.push(evHits);
  }

  // 3. Registrations (Регистрация)
  if (hasRole(req, ...ALL_ROLES)) {
    const regHits = safeSection('registrations', () => {
      const rows = query(`SELECT id, title, description, location, organizer, eventDate FROM registrations`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const plainDesc = stripHtml(r.description);
        const sc = scoreFields(
          [
            { value: r.title, weight: 28 },
            { value: r.location, weight: 14 },
            { value: r.organizer, weight: 12 },
            { value: plainDesc, weight: 8 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          const titleScore = scoreMatch(r.title, phrase, tokens, 28);
          const sub =
            titleScore >= sc
              ? [r.eventDate, r.location].filter(Boolean).join(' · ')
              : findSnippet(plainDesc || r.location || r.organizer, phrase, tokens);
          hits.push({
            id: r.id,
            title: r.title || 'Регистрация',
            subtitle: sub,
            type: 'registration',
            link: `/registrations`,
            avatar: '',
            score: sc + 12,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (regHits.length) sections.push(regHits);
  }

  // 4. Content plan (Контент-план)
  if (hasRole(req, ...ALL_ROLES)) {
    const contentHits = safeSection('content', () => {
      const rows = query(`SELECT id, title, platform, content FROM content_posts`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const plain = stripHtml(r.content);
        const sc = scoreFields(
          [
            { value: r.title, weight: 26 },
            { value: plain, weight: 10 },
            { value: r.platform, weight: 6 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          const titleScore = scoreMatch(r.title, phrase, tokens, 26);
          const sub = titleScore >= sc ? r.platform || '' : findSnippet(plain, phrase, tokens) || r.platform || '';
          hits.push({
            id: r.id,
            title: r.title || 'Пост',
            subtitle: sub,
            type: 'content',
            link: `/content?post=${r.id}`,
            avatar: '',
            score: sc + 10,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (contentHits.length) sections.push(contentHits);
  }

  // 5. Surveys (Опросы)
  if (hasRole(req, ...ALL_ROLES)) {
    const surveyHits = safeSection('surveys', () => {
      const rows = query(`SELECT id, name AS title, description FROM surveys`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const plain = stripHtml(r.description);
        const sc = scoreFields(
          [
            { value: r.title, weight: 26 },
            { value: plain, weight: 10 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          const titleScore = scoreMatch(r.title, phrase, tokens, 26);
          const sub = titleScore >= sc ? '' : findSnippet(plain, phrase, tokens);
          hits.push({
            id: r.id,
            title: r.title || 'Опрос',
            subtitle: sub,
            type: 'survey',
            link: `/surveys`,
            avatar: '',
            score: sc + 10,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (surveyHits.length) sections.push(surveyHits);
  }

  // 6. Quizzes (Квизы)
  if (hasRole(req, ...ALL_ROLES)) {
    const quizHits = safeSection('quizzes', () => {
      const rows = query(`SELECT id, title, organizer, description FROM quizzes`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const plain = stripHtml(r.description);
        const sc = scoreFields(
          [
            { value: r.title, weight: 26 },
            { value: r.organizer, weight: 12 },
            { value: plain, weight: 10 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          const titleScore = scoreMatch(r.title, phrase, tokens, 26);
          const sub = titleScore >= sc ? r.organizer || '' : findSnippet(plain || r.organizer, phrase, tokens);
          hits.push({
            id: r.id,
            title: r.title || 'Квиз',
            subtitle: sub,
            type: 'quiz',
            link: `/quizzes`,
            avatar: '',
            score: sc + 10,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (quizHits.length) sections.push(quizHits);
  }

  // 7. Lists & list entries (Списки и контакты в них)
  if (hasRole(req, ...ALL_ROLES)) {
    const listHits = safeSection('lists', () => {
      const hits: SearchResult[] = [];
      const lists = query(`SELECT id, name, description FROM lists`);
      for (const l of lists) {
        const plain = stripHtml(l.description);
        const sc = scoreFields(
          [
            { value: l.name, weight: 26 },
            { value: plain, weight: 8 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          hits.push({
            id: l.id,
            title: l.name || 'Список',
            subtitle: plain || 'Список контактов',
            type: 'list',
            link: `/lists`,
            avatar: '',
            score: sc + 10,
          });
        }
      }
      try {
        const entries = query(`
          SELECT e.id, e.lastName, e.firstName, e.patronymic, e.phone, e.email, e.comment, e.listId, l.name AS listName
          FROM list_entries e
          JOIN lists l ON l.id = e.listId
          WHERE COALESCE(e.deleted, 0) = 0
          LIMIT 500
        `);
        for (const e of entries) {
          const fullName = [e.lastName, e.firstName, e.patronymic].filter(Boolean).join(' ').trim();
          const sc = scoreFields(
            [
              { value: fullName, weight: 22 },
              { value: e.phone, weight: 16 },
              { value: e.email, weight: 16 },
              { value: e.comment, weight: 6 },
            ],
            phrase,
            tokens
          );
          if (sc > 0 && hits.length < perSectionLimit * 2) {
            hits.push({
              id: e.id,
              title: fullName || e.phone || e.email || 'Запись списка',
              subtitle: [e.listName, e.phone || e.email].filter(Boolean).join(' · '),
              type: 'list',
              link: `/lists`,
              avatar: '',
              score: sc + 4,
            });
          }
        }
      } catch { /* optional */ }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (listHits.length) sections.push(listHits);
  }

  // 8. Widgets (Виджеты)
  if (hasRole(req, ...ALL_ROLES)) {
    const widgetHits = safeSection('widgets', () => {
      const rows = query(`SELECT id, title, description, category, folder FROM widgets`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const sc = scoreFields(
          [
            { value: r.title, weight: 26 },
            { value: r.description, weight: 10 },
            { value: r.category, weight: 10 },
            { value: r.folder, weight: 8 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          hits.push({
            id: r.id,
            title: r.title || 'Виджет',
            subtitle: r.category || r.folder || stripHtml(r.description) || '',
            type: 'widget',
            link: `/widgets`,
            avatar: '',
            score: sc + 9,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (widgetHits.length) sections.push(widgetHits);
  }

  // 9. Activities on visit-norilsk / Мандариновая бойня (NY2027)
  if (hasRole(req, ...ALL_ROLES)) {
    const actHits = safeSection('activities', () => {
      const hits: SearchResult[] = [];
      const activityTitle = 'Мандариновая бойня';
      const activityDesc = 'Активности на visit-norilsk · NY2027 · новогодняя игра охота за мандаринами';
      const actScore = scoreFields(
        [
          { value: activityTitle, weight: 28 },
          { value: activityDesc, weight: 16 },
          { value: 'visit-norilsk активности', weight: 18 },
        ],
        phrase,
        tokens
      );
      if (actScore > 0) {
        hits.push({
          id: 'ny2027-mandarins',
          title: 'Мандариновая бойня',
          subtitle: 'Активности на visit-norilsk',
          type: 'activity',
          link: `/ny2027/mandarins`,
          avatar: '',
          score: actScore + 12,
        });
      }
      try {
        const players = query(`SELECT id, name, phone, score FROM ny2027_results LIMIT 300`);
        for (const p of players) {
          const sc = scoreFields(
            [
              { value: p.name, weight: 20 },
              { value: p.phone, weight: 14 },
            ],
            phrase,
            tokens
          );
          if (sc > 0 && hits.length < perSectionLimit) {
            hits.push({
              id: `ny-${p.id}`,
              title: p.name || p.phone,
              subtitle: `Мандариновая бойня · ${p.score} 🍊`,
              type: 'activity',
              link: `/ny2027/mandarins`,
              avatar: '',
              score: sc + 4,
            });
          }
        }
      } catch { /* optional */ }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (actHits.length) sections.push(actHits);
  }

  // 10. Knowledge base (База знаний)
  if (hasRole(req, ...ALL_ROLES)) {
    const kbHits = safeSection('knowledge_base', () => {
      const rows = query(`SELECT id, title, content, category, tags FROM knowledge_base`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const plain = stripHtml(r.content);
        const sc = scoreFields(
          [
            { value: r.title, weight: 28 },
            { value: r.category, weight: 14 },
            { value: r.tags, weight: 14 },
            { value: plain, weight: 8 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          const titleScore = scoreMatch(r.title, phrase, tokens, 28);
          const sub = titleScore >= sc ? r.category || '' : findSnippet(plain || r.category || r.tags, phrase, tokens);
          hits.push({
            id: r.id,
            title: r.title || 'Статья',
            subtitle: sub,
            type: 'knowledge',
            link: `/knowledge?article=${r.id}`,
            avatar: '',
            score: sc + 10,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (kbHits.length) sections.push(kbHits);
  }

  // 11. Partners (Партнёры)
  if (hasRole(req, ...WRITE_ROLES)) {
    const partnerHits = safeSection('partners', () => {
      const rows = query(`SELECT id, name AS title, category, notes, contactPerson, email, phone FROM partners`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const sc = scoreFields(
          [
            { value: r.title, weight: 28 },
            { value: r.contactPerson, weight: 16 },
            { value: r.category, weight: 12 },
            { value: r.phone, weight: 12 },
            { value: r.email, weight: 12 },
            { value: r.notes, weight: 8 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          hits.push({
            id: r.id,
            title: r.title || 'Партнёр',
            subtitle: r.contactPerson || r.category || '',
            type: 'partner',
            link: `/partners`,
            avatar: '',
            score: sc + 10,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (partnerHits.length) sections.push(partnerHits);
  }

  // 12. Ideas (Идеи)
  if (hasRole(req, ...ALL_ROLES)) {
    const ideaHits = safeSection('ideas', () => {
      const rows = query(`SELECT id, title, content FROM ideas`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const plain = stripHtml(r.content);
        const sc = scoreFields(
          [
            { value: r.title, weight: 26 },
            { value: plain, weight: 10 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          const titleScore = scoreMatch(r.title, phrase, tokens, 26);
          const sub = titleScore >= sc ? '' : findSnippet(plain, phrase, tokens);
          hits.push({
            id: r.id,
            title: r.title || 'Идея',
            subtitle: sub,
            type: 'idea',
            link: `/ideas`,
            avatar: '',
            score: sc + 9,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (ideaHits.length) sections.push(ideaHits);
  }

  // 13. Brand bank (Банк промо)
  if (hasRole(req, ...ALL_ROLES)) {
    const brandHits = safeSection('brand_assets', () => {
      const rows = query(`SELECT id, name, category, description FROM brand_assets`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const sc = scoreFields(
          [
            { value: r.name, weight: 26 },
            { value: r.category, weight: 14 },
            { value: r.description, weight: 10 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          hits.push({
            id: r.id,
            title: r.name || 'Материал банка промо',
            subtitle: r.category || r.description || '',
            type: 'brand',
            link: `/brandbank`,
            avatar: '',
            score: sc + 9,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (brandHits.length) sections.push(brandHits);
  }

  // 14. Materials (Файлы — имя, папка и содержимое небольших текстовых файлов)
  if (hasRole(req, ...ALL_ROLES)) {
    const matHits = safeSection('materials', () => {
      const rows = query(`SELECT id, name AS title, folder AS subtitle, url, mimeType FROM materials`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const sc = scoreFields(
          [
            { value: r.title, weight: 24 },
            { value: r.subtitle, weight: 12 },
          ],
          phrase,
          tokens
        );
        let finalScore = sc;
        let snippet = sc > 0 && scoreMatch(r.subtitle, phrase, tokens) > scoreMatch(r.title, phrase, tokens) ? String(r.subtitle || '') : '';
        if (finalScore === 0) {
          const snip = textFileSnippet(r.url, r.mimeType, phrase, tokens);
          if (snip) {
            finalScore = 22;
            snippet = snip;
          }
        }
        if (finalScore > 0) {
          hits.push({
            id: r.id,
            title: r.title || 'Файл',
            subtitle: snippet || r.subtitle || '',
            type: 'material',
            link: `/materials`,
            avatar: '',
            score: finalScore + 6,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, perSectionLimit);
    });
    if (matHits.length) sections.push(matHits);
  }

  // 15. Kanban tasks (Задачи пользователя)
  if (hasRole(req, ...ALL_ROLES)) {
    const taskHits = safeSection('kanban_tasks', () => {
      let rows: any[];
      try {
        rows = query(`SELECT id, title, description, status FROM kanban_tasks WHERE userId = ? AND archived = 0`, [req.user?.id]);
      } catch {
        rows = query(`SELECT id, title, status FROM kanban_tasks WHERE userId = ?`, [req.user?.id]);
      }
      const hits: SearchResult[] = [];
      for (const t of rows) {
        const sc = scoreFields(
          [
            { value: t.title, weight: 24 },
            { value: stripHtml(t.description), weight: 10 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          hits.push({
            id: t.id,
            title: t.title || 'Задача',
            subtitle: t.status || '',
            type: 'task',
            link: `/kanban`,
            avatar: '',
            score: sc + 7,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, 4);
    });
    if (taskHits.length) sections.push(taskHits);
  }

  // 16. Users (Пользователи)
  if (hasRole(req, ...ALL_ROLES)) {
    const userHits = safeSection('users', () => {
      let rows: any[];
      try {
        rows = query(`SELECT id, fullName AS title, username, position, avatar FROM users`);
      } catch {
        rows = query(`SELECT id, fullName AS title, username FROM users`);
      }
      const hits: SearchResult[] = [];
      for (const u of rows) {
        const sc = scoreFields(
          [
            { value: u.title, weight: 22 },
            { value: u.username, weight: 20 },
            { value: u.position, weight: 10 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          hits.push({
            id: u.id,
            title: u.title || u.username || 'Пользователь',
            subtitle: u.username ? `@${u.username}` : u.position || '',
            type: 'user',
            link: `/users`,
            avatar: u.avatar || '',
            score: sc + 5,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, 4);
    });
    if (userHits.length) sections.push(userHits);
  }

  // 17. Inventory (Оборудование)
  if (hasRole(req, ...INVENTORY_ROLES)) {
    const invHits = safeSection('inventory', () => {
      const rows = query(`SELECT id, name AS title, location, type, responsiblePerson FROM inventory`);
      const hits: SearchResult[] = [];
      for (const r of rows) {
        const sc = scoreFields(
          [
            { value: r.title, weight: 24 },
            { value: r.location, weight: 12 },
            { value: r.type, weight: 12 },
            { value: r.responsiblePerson, weight: 10 },
          ],
          phrase,
          tokens
        );
        if (sc > 0) {
          hits.push({
            id: r.id,
            title: r.title || 'Оборудование',
            subtitle: r.location || r.type || '',
            type: 'inventory',
            link: `/inventory`,
            avatar: '',
            score: sc + 6,
          });
        }
      }
      return hits.sort((a, b) => b.score - a.score).slice(0, 4);
    });
    if (invHits.length) sections.push(invHits);
  }

  // Merge results fairly: round-robin top hits from every matching section first,
  // then remaining by score, so no single noisy section (like tasks/materials) hides projects or other modules.
  const merged: SearchResult[] = [];
  const pickedIds = new Set<string>();
  let round = 0;
  let addedInRound = true;
  while (merged.length < 35 && addedInRound) {
    addedInRound = false;
    for (const sec of sections) {
      if (round < sec.length && merged.length < 35) {
        const item = sec[round];
        const key = `${item.type}-${item.id}`;
        if (!pickedIds.has(key)) {
          pickedIds.add(key);
          merged.push(item);
          addedInRound = true;
        }
      }
    }
    round++;
  }

  // Sort final list by relevance score descending while keeping top-tier items on top
  merged.sort((a, b) => b.score - a.score);

  const data = merged.slice(0, 30).map(({ score: _score, ...rest }) => rest);
  res.json({ success: true, data });
}

const TEXT_EXT = /\.(txt|md|csv|json|html?|xml|log|yml|yaml|tsv|sql|js|ts|tsx|css)$/i;

/** Read small text files and find a snippet around the query */
function textFileSnippet(url: string | null, mimeType: string | null, phrase: string, tokens: string[]): string | null {
  if (!url) return null;
  const looksText = TEXT_EXT.test(url) || (mimeType || '').startsWith('text/') || (mimeType || '').includes('json');
  if (!looksText) return null;
  try {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    const { UPLOADS_DIR } = require('../paths') as typeof import('../paths');
    const file = path.basename(String(url).split('?')[0]);
    const full = path.join(UPLOADS_DIR, file);
    const st = fs.statSync(full);
    if (st.size > 512 * 1024) return null;
    const text = fs.readFileSync(full, 'utf8');
    const low = text.toLowerCase();
    let idx = low.indexOf(phrase);
    let matchLen = phrase.length;
    if (idx === -1 && tokens.length > 0) {
      for (const t of tokens) {
        const p = low.indexOf(t);
        if (p !== -1 && (idx === -1 || p < idx)) {
          idx = p;
          matchLen = t.length;
        }
      }
    }
    if (idx === -1) return null;
    const start = Math.max(0, idx - 40);
    const end = Math.min(text.length, idx + matchLen + 60);
    return '…' + text.slice(start, end).replace(/\s+/g, ' ').trim() + '…';
  } catch {
    return null;
  }
}
