import sharp from 'sharp';
import path from 'path';
import fs from 'fs';
import { UPLOADS_DIR } from '../paths';

const THUMB_WIDTH = 400;
const THUMB_QUALITY = 70;

const IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif', '.jfif'];

function getThumbDir(): string {
  const dir = path.join(UPLOADS_DIR, 'thumbs');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export async function generateThumbnail(filePath: string): Promise<string | null> {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const ext = path.extname(filePath).toLowerCase();
  if (!IMAGE_EXTS.includes(ext)) return null;

  const thumbDir = getThumbDir();
  const filename = path.basename(filePath);

  // Reuse existing thumbnail saved under original filename (backward compat)
  const legacyThumbPath = path.join(thumbDir, filename);
  if (fs.existsSync(legacyThumbPath) && fs.statSync(legacyThumbPath).size > 0) {
    return `/uploads/thumbs/${filename}`;
  }

  // Write JPEG thumbnail with .jpg extension so Content-Type matches JPEG bytes under nosniff
  const jpgName = `${path.parse(filename).name}.jpg`;
  const thumbPath = path.join(thumbDir, jpgName);
  if (fs.existsSync(thumbPath) && fs.statSync(thumbPath).size > 0) {
    return `/uploads/thumbs/${jpgName}`;
  }

  try {
    await sharp(filePath)
      .resize(THUMB_WIDTH, null, { withoutEnlargement: true })
      .jpeg({ quality: THUMB_QUALITY })
      .toFile(thumbPath);
    return `/uploads/thumbs/${jpgName}`;
  } catch (err) {
    console.error('Thumbnail generation failed:', err);
    return null;
  }
}
