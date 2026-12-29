import { Router } from 'express';
import {
  getWidgets, getWidgetById, createWidget, updateWidget, deleteWidget,
  uploadImage, togglePublish, togglePin, duplicateWidget,
  updatePublishSettings, getPublicWidget,
  uploadGalleryImage, getGalleryImages, deleteGalleryImage,
} from '../controllers/widgetController';
import { authenticateToken, requireRole } from '../middleware/auth';
import { upload } from '../middleware/upload';

const router = Router();

// ── Public route ──
router.get('/w/:slug', getPublicWidget);

// ── Authenticated routes ──
const authRouter = Router();
authRouter.use(authenticateToken);

authRouter.get('/', getWidgets);
authRouter.get('/:id', getWidgetById);
const widgetWriteRoles = ['super_admin', 'руководитель', 'редактор', 'smm', 'информационный'] as const;
authRouter.post('/', requireRole(...widgetWriteRoles), createWidget);
authRouter.put('/:id', requireRole(...widgetWriteRoles), updateWidget);
authRouter.delete('/:id', requireRole(...widgetWriteRoles), deleteWidget);
authRouter.post('/:id/image', requireRole(...widgetWriteRoles), upload.single('file'), uploadImage);
authRouter.put('/:id/publish', requireRole(...widgetWriteRoles), togglePublish);
authRouter.put('/:id/pin', requireRole(...widgetWriteRoles), togglePin);
authRouter.post('/:id/duplicate', requireRole(...widgetWriteRoles), duplicateWidget);
authRouter.put('/:id/publish-settings', requireRole(...widgetWriteRoles), updatePublishSettings);

// Gallery
authRouter.get('/:id/gallery', getGalleryImages);
authRouter.post('/:id/gallery', requireRole(...widgetWriteRoles), upload.single('file'), uploadGalleryImage);
authRouter.delete('/:id/gallery/:imageId', requireRole(...widgetWriteRoles), deleteGalleryImage);

export { router as publicWidgetRouter, authRouter as widgetAuthRouter };