import { Router } from 'express';
import { authenticateToken } from '../middleware/auth';
import { rateLimitSubmit } from '../middleware/rateLimit';
import {
  submitNy2027Result,
  listNy2027Results,
  deleteNy2027Result,
  clearNy2027Results,
  getNy2027State,
  checkNy2027Result,
  getNy2027Settings,
  updateNy2027Settings,
  restartNy2027,
  startNy2027Run,
} from '../controllers/ny2027Controller';

// Админская часть — только для авторизованных.
// auth вешаем на конкретные роуты, а не router.use(): иначе он перехватывает
// и публичные маршруты, уходя в 401.
const router = Router();
router.get('/ny2027/results', authenticateToken, listNy2027Results);
router.delete('/ny2027/results', authenticateToken, clearNy2027Results);
router.delete('/ny2027/results/:id', authenticateToken, deleteNy2027Result);
router.get('/ny2027/settings', authenticateToken, getNy2027Settings);
router.put('/ny2027/settings', authenticateToken, updateNy2027Settings);
router.post('/ny2027/restart', authenticateToken, restartNy2027);

// Публичная часть — игра на сайтах (Тильда) без логина
const publicRouter = Router();
publicRouter.get('/ny2027/state', getNy2027State);
publicRouter.post('/ny2027/run/start', rateLimitSubmit, startNy2027Run);
publicRouter.get('/ny2027/results/check', checkNy2027Result);
publicRouter.post('/ny2027/results', rateLimitSubmit, submitNy2027Result);

export { publicRouter };
export default router;
