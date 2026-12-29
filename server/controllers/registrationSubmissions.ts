import { Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { query, get, run, transaction } from '../db/database';
import { AuthRequest } from '../middleware/auth';
import { sendRegistrationConfirm, sendWaitlistPromotion } from '../utils/email';
import { createNotification } from './notificationController';
import { logActivity } from '../utils/activityLogger';

function parseSettingsObj(val: unknown): Record<string, any> {
  if (typeof val === 'string') {
    try {
      const p = JSON.parse(val || '{}');
      return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
    } catch {
      return {};
    }
  }
  if (val && typeof val === 'object' && !Array.isArray(val)) return val as Record<string, any>;
  return {};
}

function isFieldVisible(field: any, answers: Record<string, any>): boolean {
  const s = parseSettingsObj(field?.settings);
  if (!s.showIf || !s.showIf.fieldId) return true;
  const depRaw = answers?.[s.showIf.fieldId];
  const depValue = Array.isArray(depRaw) ? depRaw.map((x) => String(x)).join(', ') : (depRaw == null ? '' : String(depRaw));
  const op = s.showIf.operator || 'equals';
  const target = s.showIf.value == null ? '' : String(s.showIf.value);
  if (op === 'equals') return depValue === target;
  if (op === 'not_equals') return depValue !== target;
  if (op === 'contains') {
    if (Array.isArray(depRaw)) return depRaw.some((x) => String(x).includes(target));
    return depValue.includes(target);
  }
  if (op === 'not_empty') return depValue.length > 0;
  if (op === 'empty') return depValue.length === 0;
  return true;
}

function generateUniqueConfirmCode(registrationId: string): string {
  let code = String(Math.floor(1000 + Math.random() * 9000));
  for (let i = 0; i < 20; i++) {
    code = String(Math.floor(1000 + Math.random() * 9000));
    const exists = get(
      'SELECT 1 FROM registration_submissions WHERE registrationId = ? AND confirmCode = ?',
      [registrationId, code]
    );
    if (!exists) return code;
  }
  return code;
}

function parseRegWindowTs(raw: unknown): number {
  if (!raw || typeof raw !== 'string') return NaN;
  const s = raw.trim();
  if (!s) return NaN;
  return s.includes('T') || s.includes('-')
    ? (/[Zz]|[+-]\d{2}:?\d{2}$/.test(s) ? new Date(s).getTime() : new Date(s.replace(' ', 'T') + '+07:00').getTime())
    : NaN;
}

function recalculateWaitlistPositions(regId: string): void {
  const waitlist = query(
    "SELECT id FROM registration_submissions WHERE registrationId = ? AND status = 'waitlist' ORDER BY position ASC, createdAt ASC",
    [regId]
  ) as any[];
  waitlist.forEach((w, i) => {
    run('UPDATE registration_submissions SET position = ? WHERE id = ?', [i + 1, w.id]);
  });
}

function promoteFirstWaitlist(
  regId: string,
  origin: string,
  targetStatus: 'registered' | 'confirmed' = 'registered'
): any | null {
  const regInfo = get(
    'SELECT id, title, eventDate, eventTime, location, mapCoords, organizer, description, checkinEnabled, maxParticipants FROM registrations WHERE id = ?',
    [regId]
  );
  if (!regInfo) return null;

  const activeCount = get(
    "SELECT COUNT(*) as cnt FROM registration_submissions WHERE registrationId = ? AND status IN ('registered', 'confirmed')",
    [regId]
  )?.cnt || 0;
  const hasSeat = !regInfo.maxParticipants || regInfo.maxParticipants <= 0 || activeCount < regInfo.maxParticipants;

  let promoted: any = null;
  transaction(() => {
    if (hasSeat) {
      const firstWaitlist = get(
        "SELECT id FROM registration_submissions WHERE registrationId = ? AND status = 'waitlist' ORDER BY position ASC, createdAt ASC LIMIT 1",
        [regId]
      ) as any;
      if (firstWaitlist) {
        run(
          "UPDATE registration_submissions SET status = ?, position = 0, updatedAt = datetime('now') WHERE id = ?",
          [targetStatus, firstWaitlist.id]
        );
        promoted = get('SELECT * FROM registration_submissions WHERE id = ?', [firstWaitlist.id]);
      }
    }
    recalculateWaitlistPositions(regId);
  });

  if (promoted) {
    (async () => {
      try {
        if (promoted.contactEmail) {
          await sendWaitlistPromotion(promoted.contactEmail, {
            name: promoted.contactName || 'Участник',
            eventTitle: regInfo.title,
            eventDate: regInfo.eventDate,
            eventTime: regInfo.eventTime,
            location: regInfo.location,
            mapCoords: regInfo.mapCoords,
            organizer: regInfo.organizer,
            description: regInfo.description,
            checkinToken: (regInfo.checkinEnabled !== 0 ? promoted.checkinToken : '') || '',
            confirmCode: (regInfo.checkinEnabled !== 0 ? promoted.confirmCode : '') || '',
            cancelToken: promoted.cancelToken || '',
            checkinEnabled: regInfo.checkinEnabled !== 0,
            origin,
          });
        }
        if (promoted.userId) {
          createNotification({
            userId: promoted.userId,
            type: 'registration',
            title: 'Вы зарегистрированы!',
            body: `Место освободилось. Вы переведены из листа ожидания в "${regInfo.title}"`,
            link: '/registrations',
          });
        }
      } catch (e) {
        console.error('[Registration] promotion notify error:', e);
      }
    })();
  }

  return promoted;
}

// ── Public: get registration by slug ──

export const getBySlug = (req: AuthRequest, res: Response) => {
  try {
    const { slug } = req.params;
    const reg = get(`
      SELECT r.*,
        (SELECT COUNT(*) FROM registration_submissions rs WHERE rs.registrationId = r.id AND rs.status IN ('registered', 'confirmed')) as confirmedCount,
        (SELECT COUNT(*) FROM registration_submissions rs WHERE rs.registrationId = r.id AND rs.status = 'waitlist') as waitlistCount
      FROM registrations r WHERE r.publicSlug = ?
    `, [slug]);
    if (!reg) return res.status(404).json({ success: false, error: 'Регистрация не найдена' });

    const fields = query('SELECT * FROM registration_fields WHERE registrationId = ? ORDER BY position ASC', [reg.id]);
    const media = query('SELECT * FROM registration_media WHERE registrationId = ? ORDER BY position ASC', [reg.id]);

    if (reg.status === 'draft') return res.status(200).json({ success: true, data: { ...reg, fields, media }, draft: true });

    res.json({ success: true, data: { ...reg, fields, media } });
  } catch (error) {
    console.error('GetBySlug error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

// ── Public: submit registration ──

export const submitRegistration = (req: AuthRequest, res: Response) => {
  try {
    const { slug } = req.params;
    const reg = get('SELECT * FROM registrations WHERE publicSlug = ?', [slug]);
    if (!reg) return res.status(404).json({ success: false, error: 'Регистрация не найдена' });
    if (reg.status !== 'active') return res.status(400).json({ success: false, error: 'Регистрация не активна' });

    const nowMs = Date.now();
    if (reg.registrationStart) {
      const startTs = parseRegWindowTs(reg.registrationStart);
      if (Number.isFinite(startTs) && nowMs < startTs) {
        return res.status(400).json({ success: false, error: 'Регистрация ещё не началась' });
      }
    }
    if (reg.registrationEnd) {
      const endTs = parseRegWindowTs(reg.registrationEnd);
      if (Number.isFinite(endTs) && nowMs > endTs) {
        return res.status(400).json({ success: false, error: 'Регистрация уже завершена' });
      }
    }

    const { answers, contactName, contactLastName, contactFirstName, contactPatronymic, contactEmail, contactPhone } = req.body;

    // ФИО: require lastName + firstName, patronymic optional
    const lastName = (contactLastName || '').trim();
    const firstName = (contactFirstName || '').trim();
    const patronymic = (contactPatronymic || '').trim();
    // Backward compat: if old contactName sent, use as firstName
    const effectiveFirstName = firstName || (contactName || '').trim();
    const effectiveLastName = lastName;
    if (!effectiveLastName) return res.status(400).json({ success: false, error: 'Фамилия обязательна' });
    if (!effectiveFirstName) return res.status(400).json({ success: false, error: 'Имя обязательно' });
    const fullName = [effectiveLastName, effectiveFirstName, patronymic].filter(Boolean).join(' ');

    // Check required fields (skipping conditionally hidden showIf fields)
    const fields = query('SELECT * FROM registration_fields WHERE registrationId = ? AND required = 1', [reg.id]);
    for (const field of fields) {
      if (!isFieldVisible(field, answers || {})) continue;
      const val = answers?.[field.id];
      if (!val || (typeof val === 'string' && !val.trim())) {
        return res.status(400).json({ success: false, error: `Поле "${field.label}" обязательно` });
      }
    }

    // Check for duplicate registration (same email + same event)
    if (contactEmail) {
      const existing = get("SELECT id, status FROM registration_submissions WHERE registrationId = ? AND contactEmail = ? AND status != 'cancelled'", [reg.id, contactEmail]);
      if (existing) {
        return res.status(400).json({ success: false, error: 'Этот email уже зарегистрирован на мероприятие' });
      }
    }

    // Determine status based on limit
    const registeredCount = get('SELECT COUNT(*) as cnt FROM registration_submissions WHERE registrationId = ? AND status IN (?, ?)', [reg.id, 'registered', 'confirmed'])?.cnt || 0;
    let status = 'registered';
    let position = 0;

    if (reg.maxParticipants > 0 && registeredCount >= reg.maxParticipants) {
      // All spots taken
      if (!reg.waitlistEnabled) {
        // No waitlist — registration is closed
        return res.status(400).json({ success: false, error: 'Все места заняты. Регистрация закрыта.' });
      }

      // Waitlist enabled — check waitlist limit
      const waitlistCount = get('SELECT COUNT(*) as cnt FROM registration_submissions WHERE registrationId = ? AND status = ?', [reg.id, 'waitlist'])?.cnt || 0;

      if (reg.maxWaitlist > 0 && waitlistCount >= reg.maxWaitlist) {
        // Waitlist is also full
        return res.status(400).json({ success: false, error: 'Все места и лист ожидания заполнены. Регистрация закрыта.' });
      }

      status = 'waitlist';
      position = waitlistCount + 1;
    }

    const id = uuidv4();
    const cancelToken = uuidv4();
    const checkinToken = uuidv4();
    const confirmCode = generateUniqueConfirmCode(reg.id);

    run(`INSERT INTO registration_submissions (id, registrationId, userId, answers, contactName, contactLastName, contactFirstName, contactPatronymic, contactEmail, contactPhone, status, cancelToken, checkinToken, confirmCode, position, consent, consentAt, consentIp)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'), ?)`,
      [id, reg.id, req.user?.id || null, JSON.stringify(answers || {}), fullName, effectiveLastName, effectiveFirstName, patronymic, contactEmail || '', contactPhone || '', status, cancelToken, checkinToken, confirmCode, position,
        (req.ip || req.socket?.remoteAddress || '').toString().slice(0, 64)]);

    const submission = get('SELECT * FROM registration_submissions WHERE id = ?', [id]);
    const withCheckin = reg.checkinEnabled !== 0 && reg.checkinEnabled !== false;
    res.status(201).json({ success: true, data: { ...submission, cancelToken, checkinToken: withCheckin ? checkinToken : '', confirmCode: withCheckin ? confirmCode : '' } });

    // ── Notifications (fire-and-forget, don't block response) ──
    (async () => {
      try {
        const origin = `${req.protocol}://${req.get('host')}`;

        // 1. Email пользователю
        if (contactEmail) {
          await sendRegistrationConfirm(contactEmail, {
            name: fullName || 'Участник',
            eventTitle: reg.title,
            eventDate: reg.eventDate,
            eventTime: reg.eventTime,
            location: reg.location,
            mapCoords: reg.mapCoords,
            organizer: reg.organizer,
            description: reg.description,
            status: status as 'registered' | 'waitlist',
            position: status === 'waitlist' ? position : undefined,
            checkinToken: status === 'registered' ? checkinToken : undefined,
            confirmCode: status === 'registered' ? confirmCode : undefined,
            cancelToken,
            origin,
            checkinEnabled: withCheckin,
          });
        }

        // 2. Уведомить админов (in-app + email)
        const admins = query("SELECT id, username FROM users WHERE role IN ('super_admin', 'руководитель', 'администратор', 'admin') OR roles LIKE '%super_admin%' OR roles LIKE '%руководитель%' OR roles LIKE '%admin%'");
        for (const admin of admins) {
          const statusText = status === 'waitlist' ? 'лист ожидания' : 'зарегистрирован';
          createNotification({
            userId: admin.id,
            type: 'registration',
            title: 'Новая регистрация',
            body: `${fullName || 'Участник'} → "${reg.title}" (${statusText})`,
            link: '/registrations',
          });
        }
      } catch (notifErr) {
        console.error('[Registration] notification error:', notifErr);
      }
    })();
  } catch (error) {
    console.error('SubmitRegistration error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

// ── Admin: manually create submission (works in any status) ──

export const createAdminSubmission = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const reg = get('SELECT * FROM registrations WHERE id = ?', [id]);
    if (!reg) return res.status(404).json({ success: false, error: 'Регистрация не найдена' });

    const { contactName, contactLastName, contactFirstName, contactPatronymic, contactEmail, contactPhone, answers, sendEmail } = req.body;

    // ФИО: require lastName + firstName
    const lastName = (contactLastName || '').trim();
    const firstName = (contactFirstName || '').trim();
    const patronymic = (contactPatronymic || '').trim();
    const effectiveFirstName = firstName || (contactName || '').trim();
    const effectiveLastName = lastName;
    if (!effectiveLastName) return res.status(400).json({ success: false, error: 'Фамилия обязательна' });
    if (!effectiveFirstName) return res.status(400).json({ success: false, error: 'Имя обязательно' });
    const fullName = [effectiveLastName, effectiveFirstName, patronymic].filter(Boolean).join(' ');

    // Skip duplicate check — admin can re-add

    const submissionId = uuidv4();
    const cancelToken = uuidv4();
    const checkinToken = uuidv4();
    const confirmCode = generateUniqueConfirmCode(id);

    run(`INSERT INTO registration_submissions (id, registrationId, userId, answers, contactName, contactLastName, contactFirstName, contactPatronymic, contactEmail, contactPhone, status, cancelToken, checkinToken, confirmCode, position, consent, consentAt, consentIp)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'registered', ?, ?, ?, 0, 1, datetime('now'), ?)`,
      [submissionId, id, req.user?.id || null, JSON.stringify(answers || {}), fullName, effectiveLastName, effectiveFirstName, patronymic, contactEmail?.trim() || '', contactPhone?.trim() || '', cancelToken, checkinToken, confirmCode,
        (req.ip || req.socket?.remoteAddress || '').toString().slice(0, 64)]);

    const submission = get('SELECT * FROM registration_submissions WHERE id = ?', [submissionId]);
    const withCheckin2 = reg.checkinEnabled !== 0 && reg.checkinEnabled !== false;
    logActivity({
      req,
      type: 'submission_created',
      module: 'registrations',
      description: `Добавлена заявка участника «${fullName}» в «${reg.title}»`,
    });
    res.status(201).json({ success: true, data: { ...submission, cancelToken, checkinToken: withCheckin2 ? checkinToken : '', confirmCode: withCheckin2 ? confirmCode : '' } });

    // Send email if requested (fire-and-forget)
    if (sendEmail && contactEmail?.trim()) {
      (async () => {
        try {
          const origin = `${req.protocol}://${req.get('host')}`;
          await sendRegistrationConfirm(contactEmail.trim(), {
            name: fullName || 'Участник',
            eventTitle: reg.title,
            eventDate: reg.eventDate,
            eventTime: reg.eventTime,
            location: reg.location,
            mapCoords: reg.mapCoords,
            organizer: reg.organizer,
            description: reg.description,
            status: 'registered',
            checkinToken: withCheckin2 ? checkinToken : undefined,
            confirmCode: withCheckin2 ? confirmCode : undefined,
            cancelToken,
            checkinEnabled: withCheckin2,
            origin,
          });
        } catch (e) {
          console.error('[AdminSubmission] email error:', e);
        }
      })();
    }

    // Notify admins (fire-and-forget)
    (async () => {
      try {
        const admins = query("SELECT id FROM users WHERE role IN ('super_admin', 'руководитель', 'администратор', 'admin') OR roles LIKE '%super_admin%' OR roles LIKE '%руководитель%' OR roles LIKE '%admin%'");
        for (const admin of admins) {
          createNotification({
            userId: admin.id,
            type: 'registration',
            title: 'Добавлена заявка вручную',
            body: `${fullName} → "${reg.title}" (добавлено администратором)`,
            link: '/registrations',
          });
        }
      } catch (e) {
        console.error('[AdminSubmission] notification error:', e);
      }
    })();
  } catch (error) {
    console.error('CreateAdminSubmission error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

// ── Get submissions ──

export const getSubmissions = (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const submissions = query(`
      SELECT rs.*, u.fullName as userName
      FROM registration_submissions rs
      LEFT JOIN users u ON rs.userId = u.id
      WHERE rs.registrationId = ?
      ORDER BY rs.createdAt ASC
    `, [id]);
    res.json({ success: true, data: submissions });
  } catch (error) {
    console.error('GetSubmissions error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

// ── Cancel submission ──

export const cancelSubmission = (req: AuthRequest, res: Response) => {
  try {
    const { subId } = req.params;
    const sub = get('SELECT * FROM registration_submissions WHERE id = ?', [subId]);
    if (!sub) return res.status(404).json({ success: false, error: 'Заявка не найдена' });

    // Authorization: only owner or admin can cancel
    const callerRoles = req.user?.roles || [req.user?.role || ''];
    const isAdmin = callerRoles.some((r: string) => ['super_admin', 'руководитель', 'admin'].includes(r));
    if (sub.userId && sub.userId !== req.user?.id && !isAdmin) {
      return res.status(403).json({ success: false, error: 'Нет прав на отмену этой заявки' });
    }

    run("UPDATE registration_submissions SET status = 'cancelled', updatedAt = datetime('now') WHERE id = ?", [subId]);
    logActivity({
      req,
      type: 'submission_cancelled',
      module: 'registrations',
      description: `Отменена заявка участника «${sub.contactName || subId}»`,
    });

    // If it was registered or confirmed, promote first waitlist
    if (sub.status === 'registered' || sub.status === 'confirmed') {
      const origin = `${req.protocol}://${req.get('host')}`;
      promoteFirstWaitlist(sub.registrationId, origin, sub.status === 'confirmed' ? 'confirmed' : 'registered');
    }

    res.json({ success: true, message: 'Заявка отменена' });
  } catch (error) {
    console.error('CancelSubmission error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

// ── Cancel by token (public) ──

export const cancelByToken = (req: AuthRequest, res: Response) => {
  try {
    const { token } = req.params;
    const sub = get('SELECT * FROM registration_submissions WHERE cancelToken = ?', [token]);
    if (!sub) return res.status(404).json({ success: false, error: 'Заявка не найдена' });

    run("UPDATE registration_submissions SET status = 'cancelled', updatedAt = datetime('now') WHERE id = ?", [sub.id]);

    // Promote waitlist
    if (sub.status === 'registered' || sub.status === 'confirmed') {
      const origin = `${req.protocol}://${req.get('host')}`;
      promoteFirstWaitlist(sub.registrationId, origin, sub.status === 'confirmed' ? 'confirmed' : 'registered');
    }

    res.json({ success: true, message: 'Регистрация отменена' });
  } catch (error) {
    console.error('CancelByToken error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

// ── Update submission status ──

export const updateSubmissionStatus = (req: AuthRequest, res: Response) => {
  try {
    const { subId } = req.params;
    const { status } = req.body;
    
    if (!['registered', 'confirmed', 'waitlist', 'cancelled'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Неверный статус' });
    }
    
    const sub = get('SELECT * FROM registration_submissions WHERE id = ?', [subId]);
    if (!sub) return res.status(404).json({ success: false, error: 'Заявка не найдена' });
    
    const nextPosition = status === 'waitlist'
      ? ((get("SELECT COUNT(*) as cnt FROM registration_submissions WHERE registrationId = ? AND status = 'waitlist' AND id != ?", [sub.registrationId, subId])?.cnt || 0) + 1)
      : 0;

    run("UPDATE registration_submissions SET status = ?, position = ?, updatedAt = datetime('now') WHERE id = ?", [status, nextPosition, subId]);
    logActivity({
      req,
      type: 'submission_updated',
      module: 'registrations',
      description: `Изменён статус заявки «${sub.contactName || subId}» → ${status}`,
    });
    
    const origin = `${req.protocol}://${req.get('host')}`;
    const wasActive = sub.status === 'registered' || sub.status === 'confirmed';
    const isLeavingActive = wasActive && (status === 'cancelled' || status === 'waitlist');
    const isPromotingWaitlist = sub.status === 'waitlist' && (status === 'registered' || status === 'confirmed');

    if (isLeavingActive) {
      promoteFirstWaitlist(sub.registrationId, origin, sub.status === 'confirmed' ? 'confirmed' : 'registered');
    } else if (isPromotingWaitlist) {
      promoteFirstWaitlist(sub.registrationId, origin, status);
    } else if (sub.status === 'waitlist' && status === 'waitlist') {
      recalculateWaitlistPositions(sub.registrationId);
    }
    
    res.json({ success: true, message: 'Статус обновлён' });
  } catch (error) {
    console.error('UpdateSubmissionStatus error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};

// ── Delete submission (admin only, permanent) ──

export const deleteSubmission = (req: AuthRequest, res: Response) => {
  try {
    const { subId } = req.params;
    const sub = get('SELECT * FROM registration_submissions WHERE id = ?', [subId]);
    if (!sub) return res.status(404).json({ success: false, error: 'Заявка не найдена' });

    run('DELETE FROM registration_submissions WHERE id = ?', [subId]);
    logActivity({
      req,
      type: 'submission_deleted',
      module: 'registrations',
      description: `Удалена заявка участника «${sub.contactName || subId}»`,
    });

    if (sub.status === 'registered' || sub.status === 'confirmed') {
      const origin = `${req.protocol}://${req.get('host')}`;
      promoteFirstWaitlist(sub.registrationId, origin, sub.status === 'confirmed' ? 'confirmed' : 'registered');
    } else if (sub.status === 'waitlist') {
      recalculateWaitlistPositions(sub.registrationId);
    }

    res.json({ success: true, message: 'Заявка удалена' });
  } catch (error) {
    console.error('DeleteSubmission error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
};