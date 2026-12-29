import { Response } from 'express';
import { Router } from 'express';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { getProjects, createProject, updateProject, deleteProject, getTimeline, createTimelinePoint, updateTimelinePoint, deleteTimelinePoint, getDocuments, uploadDocument, deleteDocument } from '../controllers/projectsController';
import { authenticateToken, requireRole, AuthRequest } from '../middleware/auth';
import { upload, uploadMedia, uploadDoc } from '../middleware/upload';
import { run, get, query } from '../db/database';
import { UPLOADS_DIR } from '../paths';
import { generateThumbnail } from '../utils/thumbnail';

function isSafeLinkUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const url = raw.trim();
  if (!url) return false;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  return /^https?:\/\//i.test(url);
}

function cleanupUploadedFiles(files: Express.Multer.File[] | undefined) {
  if (!files) return;
  for (const f of files) {
    try {
      const full = path.join(UPLOADS_DIR, path.basename(f.filename));
      if (fs.existsSync(full)) fs.unlinkSync(full);
    } catch { /* ignore */ }
  }
}

const router = Router();
router.use(authenticateToken);

const projectWriteRoles = ['super_admin', 'руководитель', 'редактор', 'smm', 'информационный', 'документовед'] as const;

router.get('/', getProjects);
router.post('/', requireRole(...projectWriteRoles), createProject);
router.put('/:id', requireRole(...projectWriteRoles), updateProject);
router.delete('/:id', requireRole('super_admin', 'руководитель'), deleteProject);

// Upload image for project (media only)
router.post('/:id/image', requireRole(...projectWriteRoles), uploadMedia.single('file'), (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const file = req.file;
    if (!file) return res.status(400).json({ success: false, error: 'Файл не загружен' });
    const project = get('SELECT id FROM projects WHERE id = ?', [id]);
    if (!project) {
      cleanupUploadedFiles(file ? [file] : undefined);
      return res.status(404).json({ success: false, error: 'Проект не найден' });
    }
    const imageUrl = `/uploads/${file.filename}`;
    run("UPDATE projects SET imageUrl = ?, updatedAt = datetime('now') WHERE id = ?", [imageUrl, id]);
    res.json({ success: true, data: { imageUrl } });
  } catch (error) {
    console.error('UploadProjectImage error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
});

// Timeline
router.get('/:projectId/timeline', getTimeline);
router.post('/:projectId/timeline', requireRole(...projectWriteRoles), createTimelinePoint);
router.put('/timeline/:pointId', requireRole(...projectWriteRoles), updateTimelinePoint);
router.delete('/timeline/:pointId', requireRole('super_admin', 'руководитель'), deleteTimelinePoint);

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif|jfif)$/i;

// Documents (doc files only, multi-upload)
router.get('/:projectId/documents', getDocuments);
router.post('/:projectId/documents', requireRole(...projectWriteRoles), uploadDoc.array('files', 20), async (req: AuthRequest, res: Response) => {
  try {
    const { projectId } = req.params;
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files || files.length === 0) return res.status(400).json({ success: false, error: 'Файлы не загружены' });

    const project = get('SELECT id FROM projects WHERE id = ?', [projectId]);
    if (!project) {
      cleanupUploadedFiles(files);
      return res.status(404).json({ success: false, error: 'Проект не найден' });
    }

    const results = [];

    for (const file of files) {
      const id = uuidv4();
      const decodedName = (file as any).decodedOriginalname || file.originalname;
      const filePath = `/uploads/${file.filename}`;
      const isImg = (file.mimetype || '').startsWith('image/') || IMAGE_EXT_RE.test(decodedName);
      const thumbPath = isImg ? await generateThumbnail(file.path) : null;
      run('INSERT INTO project_documents (id, projectId, fileName, filePath, fileSize, mimeType, thumbnailPath) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, projectId, decodedName, filePath, file.size, file.mimetype, thumbPath]);
      const doc = get('SELECT * FROM project_documents WHERE id = ?', [id]);
      if (doc) results.push(doc);
    }

    res.json({ success: true, data: results });
  } catch (error) {
    console.error('UploadDocuments error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
});

// Media upload (images/videos only, multi-upload)
router.post('/:projectId/media', requireRole(...projectWriteRoles), uploadMedia.array('files', 20), async (req: AuthRequest, res: Response) => {
  try {
    const { projectId } = req.params;
    const files = req.files as Express.Multer.File[] | undefined;
    if (!files || files.length === 0) return res.status(400).json({ success: false, error: 'Файлы не загружены' });

    const project = get('SELECT id FROM projects WHERE id = ?', [projectId]);
    if (!project) {
      cleanupUploadedFiles(files);
      return res.status(404).json({ success: false, error: 'Проект не найден' });
    }

    const results = [];

    for (const file of files) {
      const id = uuidv4();
      const decodedName = (file as any).decodedOriginalname || file.originalname;
      const filePath = `/uploads/${file.filename}`;
      const thumbPath = await generateThumbnail(file.path);
      run('INSERT INTO project_documents (id, projectId, fileName, filePath, fileSize, mimeType, thumbnailPath) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [id, projectId, decodedName, filePath, file.size, file.mimetype, thumbPath]);
      const doc = get('SELECT * FROM project_documents WHERE id = ?', [id]);
      if (doc) results.push(doc);
    }

    res.json({ success: true, data: results });
  } catch (error) {
    console.error('UploadMedia error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
});

router.delete('/documents/:docId', requireRole('super_admin', 'руководитель'), deleteDocument);

// Project links
router.get('/:id/links', (req: AuthRequest, res: Response) => {
  try {
    const links = query('SELECT * FROM project_links WHERE projectId = ? ORDER BY createdAt', [req.params.id]);
    res.json({ success: true, data: links });
  } catch (error) { res.status(500).json({ success: false, error: 'Ошибка сервера' }); }
});

router.post('/:id/links', requireRole('super_admin', 'руководитель', 'редактор', 'smm', 'информационный'), (req: AuthRequest, res: Response) => {
  try {
    const { title, url, description } = req.body;
    if (!title || !url) return res.status(400).json({ success: false, error: 'Название и URL обязательны' });
    if (!isSafeLinkUrl(url)) return res.status(400).json({ success: false, error: 'Ссылка должна начинаться с http://, https:// или /' });
    const project = get('SELECT id FROM projects WHERE id = ?', [req.params.id]);
    if (!project) return res.status(404).json({ success: false, error: 'Проект не найден' });
    const id = uuidv4();
    run('INSERT INTO project_links (id, projectId, title, url, description) VALUES (?, ?, ?, ?, ?)',
      [id, req.params.id, String(title).trim(), String(url).trim(), description || '']);
    const link = get('SELECT * FROM project_links WHERE id = ?', [id]);
    res.json({ success: true, data: link });
  } catch (error) { res.status(500).json({ success: false, error: 'Ошибка сервера' }); }
});

router.delete('/:projectId/links/:linkId', requireRole('super_admin', 'руководитель'), (req: AuthRequest, res: Response) => {
  try {
    run('DELETE FROM project_links WHERE id = ? AND projectId = ?', [req.params.linkId, req.params.projectId]);
    res.json({ success: true });
  } catch (error) { res.status(500).json({ success: false, error: 'Ошибка сервера' }); }
});

export default router;
