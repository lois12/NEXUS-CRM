import { Router, Response } from 'express';
import { getAllPosts, getPostById, createPost, updatePost, deletePost, publishPost, getComments, addComment, deleteComment, unlinkPostMedia } from '../controllers/contentController';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { requireAnyRole, ROLE_SUPER, ROLE_BOSS, ROLE_INFO } from '../middleware/permissions';
import { upload } from '../middleware/upload';
import { run, get } from '../db/database';
import { generateThumbnail } from '../utils/thumbnail';

const router = Router();
router.use(authenticateToken);

// Read — доступно всем авторизованным
router.get('/', getAllPosts);
router.get('/:id', getPostById);

// Write — super_admin / руководитель / информационный (туризм = только чтение)
const canWrite = requireAnyRole(ROLE_SUPER, ROLE_BOSS, ROLE_INFO);

router.post('/', canWrite, createPost);
router.put('/:id', canWrite, updatePost);
router.delete('/:id', canWrite, deletePost);
router.post('/:id/publish', canWrite, publishPost);

// Image upload for posts
router.post('/:id/image', canWrite, upload.single('file'), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const file = req.file;
    if (!file) return res.status(400).json({ success: false, error: 'Файл не загружен' });

    const post = get('SELECT * FROM content_posts WHERE id = ?', [id]);
    if (!post) {
      unlinkPostMedia(`/uploads/${file.filename}`);
      return res.status(404).json({ success: false, error: 'Пост не найден' });
    }

    if (post.imageUrl) unlinkPostMedia(post.imageUrl);
    if (post.thumbnailUrl) unlinkPostMedia(post.thumbnailUrl, true);

    const imageUrl = `/uploads/${file.filename}`;
    const thumbUrl = await generateThumbnail(file.path);
    run("UPDATE content_posts SET imageUrl = ?, thumbnailUrl = ? WHERE id = ?", [imageUrl, thumbUrl, id]);
    res.json({ success: true, data: { imageUrl, thumbnailUrl: thumbUrl } });
  } catch (error) {
    console.error('Upload content image error:', error);
    res.status(500).json({ success: false, error: 'Ошибка сервера' });
  }
});

// Comments
router.get('/:id/comments', getComments);
router.post('/:id/comments', addComment);
router.delete('/comments/:id', deleteComment);

export default router;
