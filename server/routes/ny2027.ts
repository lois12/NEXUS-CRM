import { Router } from 'express';
import { authenticateToken } from '../middleware/auth';
import { rateLimitRegistration } from '../middleware/rateLimit';
import {
  submitNy2027Result,
  listNy2027Results,
  deleteNy2027Result,
} from '../controllers/ny2027Controller';

// Админская часть — только для авторизованных.
// auth вешаем на конкретные роуты, а не router.use(): иначе он перехватывает
// и публичный POST /ny2027/results, уходя в 401.
const router = Router();
router.get('/ny2027/results', authenticateToken, listNy2027Results);
router.delete('/ny2027/results/:id', authenticateToken, deleteNy2027Result);

// Публичная часть — форма на сайтах с игрой (Тильда) шлёт результат без логина
const publicRouter = Router();
publicRouter.post('/ny2027/results', rateLimitRegistration, submitNy2027Result);

export { publicRouter };
export default router;
