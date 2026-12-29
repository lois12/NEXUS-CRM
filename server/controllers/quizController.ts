import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, get, run, transaction } from '../db/database';
import { AuthRequest } from '../middleware/auth';
import { maskPhone, maskEmail, maskSurname } from '../utils/privacy';
import { logActivity } from '../utils/activityLogger';

function slugify(s: string): string {
  const base = String(s || 'quiz')
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'quiz'}-${uuidv4().slice(0, 8)}`;
}

function shapeQuiz(row: any) {
  if (!row) return row;
  let questions = query('SELECT * FROM quiz_questions WHERE quizId = ? ORDER BY position ASC', [row.id]) as any[];
  questions = questions.map((q) => {
    const options = query('SELECT * FROM quiz_options WHERE questionId = ? ORDER BY position ASC', [q.id]);
    return {
      ...q,
      comment: (q as any).comment || '',
      correctText: (q as any).correctText || '',
      isCorrect: !!q.isCorrect,
      options: options.map((o) => ({ ...o, isCorrect: !!o.isCorrect })),
    };
  });
  return {
    ...row,
    questions,
    participantCount: get('SELECT COUNT(*) as c FROM quiz_participants WHERE quizId = ?', [row.id])?.c || 0,
  };
}

export const listQuizzes = (req: AuthRequest, res: Response) => {
  try {
    const rows = query('SELECT * FROM quizzes ORDER BY createdAt DESC');
    res.json({ success: true, data: rows.map((r) => ({ ...r, participantCount: get('SELECT COUNT(*) as c FROM quiz_participants WHERE quizId = ?', [r.id])?.c || 0 })) });
  } catch (e) {
    console.error('ListQuizzes', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const getQuiz = (req: AuthRequest, res: Response) => {
  try {
    const row = get('SELECT * FROM quizzes WHERE id = ?', [req.params.id]);
    if (!row) return res.status(404).json({ success: false, error: 'Квиз не найден' });
    res.json({ success: true, data: shapeQuiz(row) });
  } catch (e) {
    console.error('GetQuiz', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const createQuiz = (req: AuthRequest, res: Response) => {
  try {
    const {
      title, description = '', organizer = '', imageUrl = null,
      status = 'draft', startsAt = null, endsAt = null, afterEndText = '',
    } = req.body || {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, error: 'Название обязательно' });
    }
    const id = uuidv4();
    const publicSlug = slugify(title);
    run(`INSERT INTO quizzes (id, title, description, organizer, imageUrl, publicSlug, status, startsAt, endsAt, afterEndText, createdBy)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, String(title).trim(), description, organizer, imageUrl, publicSlug, status, startsAt, endsAt, afterEndText, req.user!.id]);
    const row = get('SELECT * FROM quizzes WHERE id = ?', [id]);
    logActivity({
      req,
      type: 'quiz_created',
      module: 'quizzes',
      description: `Создан квиз «${String(title).trim()}»`,
    });
    res.status(201).json({ success: true, data: shapeQuiz(row) });
  } catch (e) {
    console.error('CreateQuiz', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const updateQuiz = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const b = req.body || {};
    const row = get('SELECT * FROM quizzes WHERE id = ?', [id]);
    if (!row) return res.status(404).json({ success: false, error: 'Квиз не найден' });

    let normalizedSlug: string | undefined;
    if (b.publicSlug !== undefined) {
      const rawSlug = String(b.publicSlug ?? '').trim().replace(/^\/+/, '');
      if (!rawSlug) {
        return res.status(400).json({ success: false, error: 'Адрес (slug) не может быть пустым' });
      }
      if (!/^[a-zA-Z0-9а-яА-ЯёЁ_-]+$/.test(rawSlug)) {
        return res.status(400).json({ success: false, error: 'Недопустимые символы в адресе (разрешены буквы, цифры, дефис и подчёркивание)' });
      }
      const taken = get('SELECT id FROM quizzes WHERE publicSlug = ? AND id != ?', [rawSlug, id]);
      if (taken) {
        return res.status(400).json({ success: false, error: 'Этот адрес (slug) уже занят другим квизом' });
      }
      normalizedSlug = rawSlug;
    }

    const fields = ['title', 'description', 'organizer', 'imageUrl', 'status', 'startsAt', 'endsAt', 'afterEndText', 'publicSlug'] as const;
    const updates: string[] = [];
    const params: any[] = [];
    for (const f of fields) {
      if (b[f] !== undefined) {
        updates.push(`${f} = ?`);
        params.push(f === 'publicSlug' ? normalizedSlug : b[f]);
      }
    }
    if (!updates.length) return res.json({ success: true, data: shapeQuiz(row) });
    updates.push("updatedAt = datetime('now')");
    params.push(id);
    run(`UPDATE quizzes SET ${updates.join(', ')} WHERE id = ?`, params);
    logActivity({
      req,
      type: 'quiz_updated',
      module: 'quizzes',
      description: `Обновлён квиз «${b.title || row.title}»`,
    });
    res.json({ success: true, data: shapeQuiz(get('SELECT * FROM quizzes WHERE id = ?', [id])) });
  } catch (e) {
    console.error('UpdateQuiz', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const deleteQuiz = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const qRow = get('SELECT title FROM quizzes WHERE id = ?', [id]) as any;
    transaction(() => {
      const qs = query('SELECT id FROM quiz_questions WHERE quizId = ?', [id]) as any[];
      for (const q of qs) {
        run('DELETE FROM quiz_options WHERE questionId = ?', [q.id]);
        run('DELETE FROM quiz_answers WHERE questionId = ?', [q.id]);
      }
      run('DELETE FROM quiz_answers WHERE participantId IN (SELECT id FROM quiz_participants WHERE quizId = ?)', [id]);
      run('DELETE FROM quiz_participants WHERE quizId = ?', [id]);
      run('DELETE FROM quiz_questions WHERE quizId = ?', [id]);
      run('DELETE FROM quizzes WHERE id = ?', [id]);
    });
    logActivity({
      req,
      type: 'quiz_deleted',
      module: 'quizzes',
      description: `Удалён квиз «${qRow?.title || id}»`,
    });
    res.json({ success: true });
  } catch (e) {
    console.error('DeleteQuiz', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const duplicateQuiz = (req: AuthRequest, res: Response) => {
  try {
    const src = get('SELECT * FROM quizzes WHERE id = ?', [req.params.id]);
    if (!src) return res.status(404).json({ success: false, error: 'Квиз не найден' });
    const newId = uuidv4();
    const publicSlug = slugify(`${src.title} copy`);
    transaction(() => {
      run(`INSERT INTO quizzes (id, title, description, organizer, imageUrl, publicSlug, status, startsAt, endsAt, afterEndText, createdBy)
           VALUES (?, ?, ?, ?, ?, ?, 'draft', NULL, NULL, ?, ?)`,
        [newId, `${src.title} (копия)`, src.description, src.organizer, src.imageUrl, publicSlug, src.afterEndText, req.user!.id]);
      const qs = query('SELECT * FROM quiz_questions WHERE quizId = ? ORDER BY position', [src.id]) as any[];
      for (const q of qs) {
        const nq = uuidv4();
        run('INSERT INTO quiz_questions (id, quizId, type, text, comment, imageUrl, videoUrl, audioUrl, points, position, correctText) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [nq, newId, q.type, q.text, (q as any).comment || '', q.imageUrl, (q as any).videoUrl || null, (q as any).audioUrl || null, q.points, q.position, (q as any).correctText || '']);
        const opts = query('SELECT * FROM quiz_options WHERE questionId = ? ORDER BY position', [q.id]) as any[];
        for (const o of opts) {
          run('INSERT INTO quiz_options (id, questionId, text, imageUrl, isCorrect, position) VALUES (?, ?, ?, ?, ?, ?)',
            [uuidv4(), nq, o.text, o.imageUrl, o.isCorrect, o.position]);
        }
      }
    });
    res.status(201).json({ success: true, data: shapeQuiz(get('SELECT * FROM quizzes WHERE id = ?', [newId])) });
  } catch (e) {
    console.error('DuplicateQuiz', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const saveQuestions = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { questions = [] } = req.body || {};
    const quiz = get('SELECT id FROM quizzes WHERE id = ?', [id]);
    if (!quiz) return res.status(404).json({ success: false, error: 'Квиз не найден' });

    transaction(() => {
      const existingQs = query('SELECT id FROM quiz_questions WHERE quizId = ?', [id]) as any[];
      const existingQIds = new Set<string>(existingQs.map((r) => r.id));
      const keptQIds = new Set<string>();

      (questions || []).forEach((q: any, qi: number) => {
        const qType = q.type === 'open' ? 'open' : 'choice';
        const qText = String(q.text || '');
        const qComment = String(q.comment || '');
        const qImage = q.imageUrl || null;
        const qVideo = q.videoUrl || null;
        const qAudio = q.audioUrl || null;
        const qPoints = Number(q.points) || 1;
        const qCorrectText = String(q.correctText || '');

        let qid: string;
        if (q.id && existingQIds.has(q.id)) {
          qid = q.id;
          keptQIds.add(qid);
          run(
            `UPDATE quiz_questions
             SET type = ?, text = ?, comment = ?, imageUrl = ?, videoUrl = ?, audioUrl = ?, points = ?, position = ?, correctText = ?
             WHERE id = ? AND quizId = ?`,
            [qType, qText, qComment, qImage, qVideo, qAudio, qPoints, qi, qCorrectText, qid, id]
          );
        } else {
          qid = (q.id && typeof q.id === 'string' && !get('SELECT 1 FROM quiz_questions WHERE id = ?', [q.id])) ? q.id : uuidv4();
          keptQIds.add(qid);
          run(
            `INSERT INTO quiz_questions (id, quizId, type, text, comment, imageUrl, videoUrl, audioUrl, points, position, correctText)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [qid, id, qType, qText, qComment, qImage, qVideo, qAudio, qPoints, qi, qCorrectText]
          );
        }

        const existingOpts = query('SELECT id FROM quiz_options WHERE questionId = ?', [qid]) as any[];
        const existingOptIds = new Set<string>(existingOpts.map((r) => r.id));
        const keptOptIds = new Set<string>();

        (q.options || []).forEach((o: any, oi: number) => {
          const oText = String(o.text || '');
          const oImg = o.imageUrl || null;
          const oCorrect = o.isCorrect ? 1 : 0;
          if (o.id && existingOptIds.has(o.id)) {
            keptOptIds.add(o.id);
            run(
              `UPDATE quiz_options SET text = ?, imageUrl = ?, isCorrect = ?, position = ? WHERE id = ? AND questionId = ?`,
              [oText, oImg, oCorrect, oi, o.id, qid]
            );
          } else {
            const oid = (o.id && typeof o.id === 'string' && !get('SELECT 1 FROM quiz_options WHERE id = ?', [o.id])) ? o.id : uuidv4();
            keptOptIds.add(oid);
            run(
              `INSERT INTO quiz_options (id, questionId, text, imageUrl, isCorrect, position) VALUES (?, ?, ?, ?, ?, ?)`,
              [oid, qid, oText, oImg, oCorrect, oi]
            );
          }
        });

        for (const oldOpt of existingOpts) {
          if (!keptOptIds.has(oldOpt.id)) {
            run('DELETE FROM quiz_options WHERE id = ?', [oldOpt.id]);
          }
        }
      });

      for (const oldQ of existingQs) {
        if (!keptQIds.has(oldQ.id)) {
          run('DELETE FROM quiz_options WHERE questionId = ?', [oldQ.id]);
          run('DELETE FROM quiz_answers WHERE questionId = ?', [oldQ.id]);
          run('DELETE FROM quiz_questions WHERE id = ?', [oldQ.id]);
        }
      }
    });

    res.json({ success: true, data: shapeQuiz(get('SELECT * FROM quizzes WHERE id = ?', [id])) });
  } catch (e) {
    console.error('SaveQuestions', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const listResults = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const rows = query(`
      SELECT * FROM quiz_participants WHERE quizId = ?
      ORDER BY score DESC, durationMs ASC, finishedAt ASC
    `, [id]);
    res.json({ success: true, data: rows });
  } catch (e) {
    console.error('ListResults', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const deleteResult = (req: AuthRequest, res: Response) => {
  try {
    const { id, participantId } = req.params;
    const quiz = get('SELECT id FROM quizzes WHERE id = ?', [id]);
    if (!quiz) return res.status(404).json({ success: false, error: 'Квиз не найден' });
    const row = get('SELECT id FROM quiz_participants WHERE id = ? AND quizId = ?', [participantId, id]);
    if (!row) return res.status(404).json({ success: false, error: 'Участник не найден' });

    transaction(() => {
      run('DELETE FROM quiz_answers WHERE participantId = ?', [participantId]);
      run('DELETE FROM quiz_participants WHERE id = ?', [participantId]);
    });
    res.json({ success: true });
  } catch (e) {
    console.error('DeleteResult', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const exportResultsPdf = (req: AuthRequest, res: Response) => {
  try {
    const quiz = get('SELECT * FROM quizzes WHERE id = ?', [req.params.id]);
    if (!quiz) return res.status(404).json({ success: false, error: 'Квиз не найден' });
    const rows = query(`
      SELECT * FROM quiz_participants WHERE quizId = ? AND finishedAt IS NOT NULL
      ORDER BY score DESC, durationMs ASC, finishedAt ASC
    `, [quiz.id]) as any[];

    const esc = (s: any) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const blur = String(req.query.blur || '') === '1';
    const reportTz = process.env.REPORT_TZ || 'Asia/Krasnoyarsk';
    const maskInitial = (v?: string | null) => {
      const s = String(v || '').trim();
      return s ? `${s[0]}.` : '';
    };
    const fmtDate = (raw?: string | null) => {
      if (!raw) return '—';
      const s = String(raw).trim();
      if (!s) return '—';
      const hasTz = /[Zz]|[+-]\d{2}:?\d{2}$/.test(s);
      const iso = hasTz ? s : (s.includes('T') ? `${s}Z` : `${s.replace(' ', 'T')}Z`);
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? s : d.toLocaleString('ru-RU', { timeZone: reportTz });
    };
    const trs = rows.map((r, i) => {
      const lastNameVal = blur ? maskSurname(r.lastName) : r.lastName;
      const firstNameVal = blur ? maskInitial(r.firstName) : r.firstName;
      const patronymicVal = blur ? maskInitial(r.patronymic) : (r.patronymic || '');
      return `
      <tr>
        <td>${i + 1}</td>
        <td>${esc([lastNameVal, firstNameVal, patronymicVal].filter(Boolean).join(' '))}</td>
        <td>${esc(blur ? maskPhone(r.phone) : r.phone || '')}</td>
        <td>${esc(blur ? maskEmail(r.email) : r.email || '')}</td>
        <td><b>${r.score}/${r.totalPoints}</b></td>
        <td>${r.startedAt ? esc(fmtDate(r.startedAt)) : '—'}</td>
        <td>${Math.round((r.durationMs || 0) / 1000)} с</td>
      </tr>`;
    }).join('');

    const html = `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8"><title>${esc(quiz.title)} — итоги</title>
<style>
  body{font-family:Arial,sans-serif;margin:28px;color:#111;font-size:12px}
  h1{font-size:18px;margin:0 0 6px}
  .sub{color:#555;margin-bottom:14px}
  table{width:100%;border-collapse:collapse;margin-top:10px}
  th,td{border:1px solid #ddd;padding:6px 8px;text-align:left}
  th{background:#f3f4f6;font-size:10px;text-transform:uppercase}
  .footer{margin-top:18px;color:#888;font-size:10px}
</style></head><body>
  <h1>${esc(quiz.title)}</h1>
  <div class="sub">Организатор: ${esc(quiz.organizer || '—')} · участников: ${rows.length}${blur ? ' · ДАННЫЕ ОБЕЗЛИЧЕНЫ (PDF с блюром)' : ''}</div>
  <table>
    <thead><tr><th>#</th><th>Участник</th><th>Телефон</th><th>Email</th><th>Балл</th><th>Начал</th><th>Время</th></tr></thead>
    <tbody>${trs || '<tr><td colspan="7">нет данных</td></tr>'}</tbody>
  </table>
  <div class="footer">NEXUS CRM · ${new Date().toLocaleString('ru-RU', { timeZone: reportTz })}</div>
  <script>window.onload = () => window.print();</script>
</body></html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (e) {
    console.error('ExportResultsPdf', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/* ── Public API ── */

function publicPhase(quiz: any): 'upcoming' | 'open' | 'finished' {
  const now = Date.now();
  const starts = quiz.startsAt ? new Date(quiz.startsAt).getTime() : null;
  const ends = quiz.endsAt ? new Date(quiz.endsAt).getTime() : null;
  // Проведён — всегда завершено
  if (quiz.status === 'conducted') return 'finished';
  if (ends && now > ends) return 'finished';
  // Запланирован с датой старта в будущем — таймер
  if (starts && now + 2000 < starts) return 'upcoming';
  return 'open';
}

export const getPublicQuiz = (req: AuthRequest, res: Response) => {
  try {
    const slug = req.params.slug;
    const row = get('SELECT * FROM quizzes WHERE publicSlug = ?', [slug]) || get('SELECT * FROM quizzes WHERE id = ?', [slug]);
    if (!row) return res.status(404).json({ success: false, error: 'Мероприятие не найдено' });
    // черновик — страница недоступна
    if (row.status === 'draft') return res.status(404).json({ success: false, error: 'Мероприятие не найдено' });

    const phase = publicPhase(row);

    const deviceId = String(req.query.deviceId || req.body?.deviceId || '').trim().slice(0, 64);
    const resumeRaw = req.query.resume ?? req.body?.resume;
    const wantResume = resumeRaw === true || resumeRaw === '1' || resumeRaw === 'true';
    let alreadyParticipated = false;
    let existingParticipantId = '';
    let pendingParticipantId = '';
    if (deviceId) {
      const prev = get('SELECT id, finishedAt FROM quiz_participants WHERE quizId = ? AND deviceId = ?', [row.id, deviceId]);
      if (prev) {
        if (prev.finishedAt) {
          alreadyParticipated = true;
          existingParticipantId = prev.id;
        } else if (wantResume) {
          alreadyParticipated = false;
          pendingParticipantId = prev.id;
          existingParticipantId = prev.id;
        } else {
          alreadyParticipated = true;
          existingParticipantId = prev.id;
          pendingParticipantId = prev.id;
        }
      }
    }

    const questions = query('SELECT id, type, text, comment, imageUrl, videoUrl, audioUrl, points, position FROM quiz_questions WHERE quizId = ? ORDER BY position', [row.id]) as any[];
    const shaped = questions.map((q) => ({
      ...q,
      options: query('SELECT id, text, imageUrl, position FROM quiz_options WHERE questionId = ? ORDER BY position', [q.id]),
    }));

    const hideQuestions = phase !== 'open' || alreadyParticipated;

    res.json({
      success: true,
      data: {
        id: row.id,
        title: row.title,
        description: row.description,
        organizer: row.organizer,
        imageUrl: row.imageUrl,
        publicSlug: row.publicSlug,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        afterEndText: row.afterEndText,
        status: row.status,
        phase,
        alreadyParticipated,
        existingParticipantId,
        pendingParticipantId,
        questions: hideQuestions ? [] : shaped,
        questionCount: questions.length,
      },
    });
  } catch (e) {
    console.error('GetPublicQuiz', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

function gradeQuestion(q: any, answer: any): { isCorrect: boolean; points: number } {
  const pts = Number(q.points) || 1;
  if (q.type === 'open') {
    const text = String(answer?.answerText || '').trim().toLowerCase();
    if (!text) return { isCorrect: false, points: 0 };
    // open: full points if not empty (manual grade later); auto-match list in q.correctText optional
    const correct = String((q as any).correctText || '').trim().toLowerCase();
    if (correct) {
      const parts = correct.split('|').map((c: string) => c.trim().toLowerCase()).filter(Boolean);
      const ok = parts.some((part: string) => {
        if (text === part) return true;
        const escaped = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(^|[\\s.,!?;:()])${escaped}([\\s.,!?;:()]|$)`, 'i').test(text);
      });
      return { isCorrect: ok, points: ok ? pts : 0 };
    }
    return { isCorrect: true, points: pts };
  }
  const selected: string[] = Array.isArray(answer?.selectedOptionIds) ? answer.selectedOptionIds : [];
  const options = query('SELECT id, isCorrect FROM quiz_options WHERE questionId = ?', [q.id]) as any[];
  const correctIds = options.filter((o) => o.isCorrect).map((o) => o.id).sort();
  const sel = [...selected].sort();
  const ok = correctIds.length === sel.length && correctIds.every((id, i) => id === sel[i]);
  return { isCorrect: ok, points: ok ? pts : 0 };
}

export const submitQuiz = (req: AuthRequest, res: Response) => {
  try {
    const { slug } = req.params;
    const quiz = get('SELECT * FROM quizzes WHERE publicSlug = ?', [slug]) || get('SELECT * FROM quizzes WHERE id = ?', [slug]);
    if (!quiz) return res.status(404).json({ success: false, error: 'Мероприятие не найдено' });
    if (quiz.status === 'draft') return res.status(404).json({ success: false, error: 'Мероприятие не найдено' });

    const phase = publicPhase(quiz);
    if (phase === 'finished') return res.status(400).json({ success: false, error: 'Мероприятие завершено' });
    if (phase === 'upcoming') return res.status(400).json({ success: false, error: 'Мероприятие ещё не началось' });

    const {
      participantId, lastName, firstName, patronymic = '', phone = '', email = '',
      consent = false, answers = [], deviceId = '',
    } = req.body || {};
    if (!lastName || !firstName) return res.status(400).json({ success: false, error: 'Фамилия и имя обязательны' });

    const dev = String(deviceId || '').trim().slice(0, 64);
    if (!dev) return res.status(400).json({ success: false, error: 'Не передан идентификатор устройства' });

    let participant = participantId ? get('SELECT * FROM quiz_participants WHERE id = ? AND quizId = ?', [participantId, quiz.id]) : null;
    if (!participantId && consent !== true) {
      return res.status(400).json({ success: false, error: 'Нужно согласие на обработку ПД' });
    }
    if (participant && consent !== true && !participant.consent) {
      return res.status(400).json({ success: false, error: 'Нужно согласие на обработку ПД' });
    }

    if (participant) {
      if (participant.finishedAt) {
        return res.status(403).json({ success: false, error: 'Вы уже проходили этот квиз' });
      }
      if (participant.deviceId && participant.deviceId !== dev) {
        return res.status(403).json({ success: false, error: 'Эта попытка привязана к другому устройству' });
      }
    }

    // одна попытка с устройства: повторный submit / новая сессия — отказ
    const existing = get('SELECT id, finishedAt FROM quiz_participants WHERE quizId = ? AND deviceId = ?', [quiz.id, dev]);
    if (existing) {
      if (existing.finishedAt) {
        return res.status(403).json({ success: false, error: 'Вы уже приняли участие в этом мероприятии', participantId: existing.id });
      }
      // стартовали, но не завершили — дописываем ту же запись
      if (!participantId || participantId !== existing.id) {
        return res.status(403).json({ success: false, error: 'Вы уже приняли участие в этом мероприятии', participantId: existing.id });
      }
    }

    const questions = query('SELECT * FROM quiz_questions WHERE quizId = ?', [quiz.id]) as any[];
    let score = 0;
    let totalPoints = 0;
    const graded: any[] = [];
    for (const q of questions) {
      totalPoints += Number(q.points) || 1;
      const a = answers.find((x: any) => x.questionId === q.id) || {};
      const g = gradeQuestion(q, a);
      score += g.points;
      graded.push({ questionId: q.id, answerText: a.answerText || '', selectedOptionIds: a.selectedOptionIds || [], ...g });
    }

    const consentIp = (req.ip || req.socket?.remoteAddress || '').toString().slice(0, 64);
    let pid = participantId;
    const nowIso = new Date().toISOString();
    let finalDurationMs = 0;

    transaction(() => {
      if (!participant) {
        pid = uuidv4();
        finalDurationMs = 0;
        run(`INSERT INTO quiz_participants
          (id, quizId, lastName, firstName, patronymic, phone, email, consent, consentAt, consentIp, startedAt, finishedAt, score, totalPoints, durationMs, deviceId)
          VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [pid, quiz.id, lastName, firstName, patronymic, phone, email, nowIso, consentIp,
            nowIso, nowIso, score, totalPoints, finalDurationMs, dev || null]);
      } else {
        const startedAt = participant.startedAt ? new Date(participant.startedAt).getTime() : Date.now();
        finalDurationMs = Math.max(0, Date.now() - startedAt);
        run(`UPDATE quiz_participants SET finishedAt = ?, score = ?, totalPoints = ?, durationMs = ? WHERE id = ?`,
          [nowIso, score, totalPoints, finalDurationMs, pid]);
      }

      run('DELETE FROM quiz_answers WHERE participantId = ?', [pid]);
      for (const g of graded) {
        run(`INSERT INTO quiz_answers (id, participantId, questionId, answerText, selectedOptionIds, isCorrect, points, answeredAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
          [uuidv4(), pid, g.questionId, g.answerText, JSON.stringify(g.selectedOptionIds), g.isCorrect ? 1 : 0, g.points]);
      }
    });

    const betterCount = get(
      `SELECT COUNT(*) as c FROM quiz_participants
       WHERE quizId = ? AND finishedAt IS NOT NULL
         AND (score > ? OR (score = ? AND durationMs < ?))`,
      [quiz.id, score, score, finalDurationMs]
    )?.c || 0;
    const rank = betterCount + 1;

    res.status(201).json({
      success: true,
      data: {
        participantId: pid,
        score, totalPoints,
        rank,
        durationMs: finalDurationMs,
        afterEndText: quiz.afterEndText,
      },
    });
  } catch (e) {
    console.error('SubmitQuiz', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const startQuiz = (req: AuthRequest, res: Response) => {
  try {
    const { slug } = req.params;
    const quiz = get('SELECT * FROM quizzes WHERE publicSlug = ?', [slug]) || get('SELECT * FROM quizzes WHERE id = ?', [slug]);
    if (!quiz) return res.status(404).json({ success: false, error: 'Мероприятие не найдено' });
    if (quiz.status === 'draft') return res.status(404).json({ success: false, error: 'Мероприятие не найдено' });

    const phase = publicPhase(quiz);
    if (phase === 'finished') return res.status(400).json({ success: false, error: 'Мероприятие завершено' });
    if (phase === 'upcoming') return res.status(400).json({ success: false, error: 'Мероприятие ещё не началось' });

    const questionCount = get('SELECT COUNT(*) as c FROM quiz_questions WHERE quizId = ?', [quiz.id])?.c || 0;
    if (questionCount === 0) {
      return res.status(400).json({ success: false, error: 'В квизе пока нет вопросов' });
    }

    const { lastName, firstName, patronymic = '', phone = '', email = '', consent = false, deviceId = '', resume = false, participantId = '' } = req.body || {};
    if (consent !== true) return res.status(400).json({ success: false, error: 'Нужно согласие на обработку ПД' });
    if (!lastName || !firstName) return res.status(400).json({ success: false, error: 'Фамилия и имя обязательны' });

    const dev = String(deviceId || '').trim().slice(0, 64);
    if (!dev) return res.status(400).json({ success: false, error: 'Не передан идентификатор устройства' });
    const dup = get('SELECT id, startedAt, finishedAt FROM quiz_participants WHERE quizId = ? AND deviceId = ?', [quiz.id, dev]);
    if (dup) {
      if (dup.finishedAt) {
        return res.status(403).json({ success: false, error: 'Вы уже приняли участие в этом мероприятии', participantId: dup.id });
      }
      if (resume === true || (participantId && participantId === dup.id)) {
        return res.status(200).json({
          success: true,
          data: { participantId: dup.id, startedAt: dup.startedAt, resumed: true },
        });
      }
      return res.status(403).json({ success: false, error: 'Вы уже приняли участие в этом мероприятии', participantId: dup.id });
    }

    const id = uuidv4();
    const consentIp = (req.ip || req.socket?.remoteAddress || '').toString().slice(0, 64);
    const nowIso = new Date().toISOString();
    run(`INSERT INTO quiz_participants (id, quizId, lastName, firstName, patronymic, phone, email, consent, consentAt, consentIp, startedAt, deviceId)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [id, quiz.id, lastName, firstName, patronymic, phone, email, nowIso, consentIp, nowIso, dev || null]);
    res.status(201).json({ success: true, data: { participantId: id, startedAt: nowIso } });
  } catch (e) {
    console.error('StartQuiz', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const getPublicResults = (req: AuthRequest, res: Response) => {
  try {
    const slug = req.params.slug;
    const quiz = get('SELECT * FROM quizzes WHERE publicSlug = ?', [slug]) || get('SELECT * FROM quizzes WHERE id = ?', [slug]);
    if (!quiz) return res.status(404).json({ success: false, error: 'Квиз не найден' });
    if (quiz.status === 'draft' || publicPhase(quiz) === 'upcoming') {
      return res.status(404).json({ success: false, error: 'Результаты недоступны' });
    }
    const rows = query(`
      SELECT id, lastName, firstName, patronymic, score, totalPoints, durationMs, finishedAt
      FROM quiz_participants WHERE quizId = ? AND finishedAt IS NOT NULL
      ORDER BY score DESC, durationMs ASC
    `, [quiz.id]) as any[];
    const maskInitial = (v?: string | null) => {
      const s = String(v || '').trim();
      return s ? `${s[0]}.` : '';
    };
    const masked = rows.map((r) => ({
      ...r,
      lastName: maskSurname(r.lastName),
      firstName: maskInitial(r.firstName),
      patronymic: maskInitial(r.patronymic),
    }));
    res.json({ success: true, data: masked });
  } catch (e) {
    console.error('GetPublicResults', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/**
 * Статистика по вопросам — сколько участников ответили верно на каждый вопрос.
 * Показывает «провальные» вопросы (малый % верных) для разбора после квиза.
 */
export const getQuestionStats = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const quiz = get('SELECT id FROM quizzes WHERE id = ?', [id]);
    if (!quiz) return res.status(404).json({ success: false, error: 'Квиз не найден' });

    const questions = query('SELECT id, type, text, position, points FROM quiz_questions WHERE quizId = ? ORDER BY position', [id]) as any[];
    const totalAnswered = get('SELECT COUNT(*) as c FROM quiz_answers a JOIN quiz_participants p ON a.participantId = p.id WHERE p.quizId = ?', [id])?.c || 0;

    const stats = questions.map((q) => {
      const rows = query('SELECT isCorrect, points FROM quiz_answers WHERE questionId = ?', [q.id]) as any[];
      const answered = rows.length;
      const correct = rows.filter((r) => r.isCorrect).length;
      const pct = answered > 0 ? Math.round((correct / answered) * 100) : null;
      return {
        questionId: q.id,
        text: q.text,
        type: q.type,
        points: q.points,
        answered,
        correct,
        wrong: answered - correct,
        pct,
      };
    });

    res.json({ success: true, data: { totalAnswered, stats } });
  } catch (e) {
    console.error('GetQuestionStats', e);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};
