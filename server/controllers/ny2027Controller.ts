import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, get, run } from '../db/database';
import { AuthRequest } from '../middleware/auth';

/**
 * NY2027 — результаты новогодней игры «поймай мандарин».
 * Публичный submit с сайтов, куда встроен скрипт (Тильда).
 * Рейтинг: сначала по количеству мандаринов, затем по времени отправки.
 */

export const submitNy2027Result = (req: Request, res: Response) => {
  try {
    const name = String(req.body?.name || '').trim().slice(0, 60);
    const phone = String(req.body?.phone || '').replace(/\D/g, '');
    const score = Math.floor(Number(req.body?.score) || 0);

    if (name.length < 2) {
      return res.status(400).json({ success: false, error: 'Укажите имя' });
    }
    if (phone.length < 10 || phone.length > 15) {
      return res.status(400).json({ success: false, error: 'Укажите телефон' });
    }
    if (!Number.isFinite(score) || score < 0 || score > 100000) {
      return res.status(400).json({ success: false, error: 'Некорректный счёт' });
    }

    const existing = get('SELECT id FROM ny2027_results WHERE phone = ?', [phone]);
    if (existing) {
      return res.status(409).json({
        success: false,
        code: 'PHONE_EXISTS',
        error: 'Этот телефон уже записан',
      });
    }

    const id = uuidv4();
    run(
      `INSERT INTO ny2027_results (id, name, phone, score, ip, userAgent) VALUES (?, ?, ?, ?, ?, ?)`,
      [
        id,
        name,
        phone,
        score,
        String(req.ip || '').slice(0, 64),
        String(req.headers['user-agent'] || '').slice(0, 200),
      ]
    );

    res.status(201).json({ success: true, data: { id, name, phone, score } });
  } catch (error) {
    // гонка двух одновременных вставок одного телефона → unique index
    const msg = String((error as Error)?.message || '');
    if (msg.includes('UNIQUE')) {
      return res.status(409).json({
        success: false,
        code: 'PHONE_EXISTS',
        error: 'Этот телефон уже записан',
      });
    }
    console.error('submitNy2027Result error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

/** Админский рейтинг: количество ↓, затем время отправки ↑ */
export const listNy2027Results = (req: AuthRequest, res: Response) => {
  try {
    const rows = query(
      `SELECT id, name, phone, score, submittedAt
       FROM ny2027_results
       ORDER BY score DESC, submittedAt ASC
       LIMIT 1000`
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('listNy2027Results error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

export const deleteNy2027Result = (req: AuthRequest, res: Response) => {
  try {
    run('DELETE FROM ny2027_results WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (error) {
    console.error('deleteNy2027Result error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};
