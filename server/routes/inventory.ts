import { Router } from 'express';
import { getInventory, createItem, updateItem, deleteItem } from '../controllers/inventoryController';
import { authenticateToken, requireRole } from '../middleware/auth';

const router = Router();
router.use(authenticateToken);

const inventoryRoles = ['super_admin', 'руководитель', 'туризм', 'мол'] as const;

router.get('/', requireRole(...inventoryRoles), getInventory);
router.post('/', requireRole(...inventoryRoles), createItem);
router.put('/:id', requireRole(...inventoryRoles), updateItem);
router.delete('/:id', requireRole('super_admin', 'руководитель'), deleteItem);

export default router;
