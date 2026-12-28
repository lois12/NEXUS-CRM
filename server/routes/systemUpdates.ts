import { Router } from 'express';
import { authenticateToken, requireRole } from '../middleware/auth';
import { asyncAuthHandler } from '../middleware/errorHandler';
import {
  listSystemUpdates,
  createSystemUpdate,
  updateSystemUpdate,
  deleteSystemUpdate,
} from '../controllers/systemUpdatesController';

const router = Router();

/**
 * @swagger
 * /api/system-updates:
 *   get:
 *     summary: Получить список обновлений системы для дашборда
 *     tags: [SystemUpdates]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: category
 *         schema:
 *           type: string
 *           enum: [all, feature, bug, optimization]
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Список обновлений и счётчики по категориям
 */
router.get('/', authenticateToken, asyncAuthHandler(listSystemUpdates));

/**
 * @swagger
 * /api/system-updates:
 *   post:
 *     summary: Добавить обновление системы (super_admin, дата автоматически)
 *     tags: [SystemUpdates]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Обновление добавлено
 */
router.post('/', authenticateToken, requireRole('super_admin'), asyncAuthHandler(createSystemUpdate));

/**
 * @swagger
 * /api/system-updates/{id}:
 *   put:
 *     summary: Редактировать обновление системы (super_admin)
 *     tags: [SystemUpdates]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Обновление сохранено
 */
router.put('/:id', authenticateToken, requireRole('super_admin'), asyncAuthHandler(updateSystemUpdate));

/**
 * @swagger
 * /api/system-updates/{id}:
 *   delete:
 *     summary: Удалить обновление системы (super_admin)
 *     tags: [SystemUpdates]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Обновление удалено
 */
router.delete('/:id', authenticateToken, requireRole('super_admin'), asyncAuthHandler(deleteSystemUpdate));

export default router;
