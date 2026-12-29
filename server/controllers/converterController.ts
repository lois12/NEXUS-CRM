import { Response } from 'express';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { AuthRequest } from '../middleware/auth';
import {
  ensureLibreOffice, convertWithLibreOffice, prepareJobDir,
  registerJob, getJob, removeJob, pendingCount, ConvJob,
} from '../utils/libreoffice';
import { pdfToXlsxBuffer } from '../utils/pdfTableExtract';
import { pdfToDocxBuffer, pdfToPptxBuffer } from '../utils/pdfTextExport';

const OFFICE_EXTS = new Set(['.docx', '.doc', '.xlsx', '.xls', '.pptx', '.ppt', '.odt', '.ods', '.odp', '.rtf', '.csv', '.txt']);

/** Cross-device safe move: copy + unlink (uploads/ and /tmp may be different filesystems). */
function moveFile(src: string, dest: string): void {
  fs.copyFileSync(src, dest);
  try { fs.unlinkSync(src); } catch {}
}

function fail(res: Response, status: number, error: string) {
  return res.status(status).json({ success: false, error });
}

/** multer отдаёт originalname в latin1 — восстанавливаем UTF-8 (как в upload.ts) */
function displayName(file: Express.Multer.File): string {
  const decoded = (file as any).decodedOriginalname;
  if (typeof decoded === 'string' && decoded) return decoded;
  try { return Buffer.from(file.originalname, 'latin1').toString('utf8'); } catch { return file.originalname; }
}

function jobResponse(job: ConvJob) {
  return {
    jobId: job.jobId,
    filename: job.originalName,
    size: job.size,
    downloadUrl: `/api/converter/download/${job.jobId}`,
  };
}

/** GET /api/converter/health */
export const health = async (req: AuthRequest, res: Response) => {
  const info = await ensureLibreOffice();
  res.json({ success: true, data: { libreoffice: info.ok, version: info.version, pending: pendingCount() } });
};

/** POST /api/converter/office-to-pdf — docx/xlsx/pptx/odt/rtf/csv/txt → PDF */
export const officeToPdf = async (req: AuthRequest, res: Response) => {
  try {
    const file = req.file;
    if (!file) return fail(res, 400, 'Файл не загружен');
    const originalName = displayName(file);

    const ext = path.extname(originalName).toLowerCase();
    if (!OFFICE_EXTS.has(ext)) {
      try { fs.unlinkSync(file.path); } catch {}
      return fail(res, 400, 'Неподдерживаемый тип файла');
    }

    const lo = await ensureLibreOffice();
    if (!lo.ok) {
      try { fs.unlinkSync(file.path); } catch {}
      return fail(res, 503, 'LibreOffice не установлен на сервере');
    }

    const { jobDir, inputPath } = prepareJobDir(originalName);
    moveFile(file.path, inputPath);

    const originalBase = path.basename(originalName, ext);
    try {
      const result = await convertWithLibreOffice(inputPath, 'pdf', originalBase);
      const job = registerJob(result.outPath, `${originalBase}.pdf`, req.user!.id);
      res.json({ success: true, data: jobResponse(job) });
    } catch (e: any) {
      try { fs.rmSync(jobDir, { recursive: true, force: true }); } catch {}
      if (e?.message === 'QUEUE_FULL') return fail(res, 429, 'Сервер перегружен, попробуйте позже');
      if (e?.message === 'CONVERT_FAILED') return fail(res, 500, 'Не удалось сконвертировать файл');
      if (e?.killed) return fail(res, 500, 'Конвертация не завершилась за 60 сек');
      console.error('officeToPdf error:', e);
      return fail(res, 500, 'Ошибка конвертации');
    }
  } catch (error) {
    if (req.file?.path) { try { fs.unlinkSync(req.file.path); } catch {} }
    console.error('officeToPdf error:', error);
    return fail(res, 500, 'Ошибка сервера');
  }
};

/** POST /api/converter/pdf-to-docx */
/** POST /api/converter/pdf-to-docx — текстовый слой PDF → DOCX (pdfjs + docx; LibreOffice Draw не умеет DOCX) */
export const pdfToDocx = async (req: AuthRequest, res: Response) => {
  try {
    const file = req.file;
    if (!file) return fail(res, 400, 'Файл не загружен');
    const originalName = displayName(file);
    if (path.extname(originalName).toLowerCase() !== '.pdf') {
      try { fs.unlinkSync(file.path); } catch {}
      return fail(res, 400, 'Ожидается PDF-файл');
    }

    const { jobDir } = prepareJobDir(originalName);
    const originalBase = path.basename(originalName, '.pdf');
    try {
      const data = new Uint8Array(fs.readFileSync(file.path));
      const buf = await pdfToDocxBuffer(data);
      const outPath = path.join(jobDir, `${originalBase}.docx`);
      fs.writeFileSync(outPath, buf);
      const job = registerJob(outPath, `${originalBase}.docx`, req.user!.id);
      res.json({ success: true, data: jobResponse(job) });
    } catch (e: any) {
      try { fs.rmSync(jobDir, { recursive: true, force: true }); } catch {}
      if (e?.message === 'PDF_NO_TEXT') return fail(res, 400, 'PDF не содержит текстового слоя (возможно, скан) — извлечь текст нельзя');
      console.error('pdfToDocx error:', e);
      return fail(res, 500, 'Не удалось конвертировать PDF в Word');
    } finally {
      try { fs.unlinkSync(file.path); } catch {}
    }
  } catch (error) {
    if (req.file?.path) { try { fs.unlinkSync(req.file.path); } catch {} }
    console.error('pdfToDocx error:', error);
    return fail(res, 500, 'Ошибка сервера');
  }
};

/** POST /api/converter/pdf-to-xlsx — table extraction via pdfjs text layer */
export const pdfToXlsx = async (req: AuthRequest, res: Response) => {
  try {
    const file = req.file;
    if (!file) return fail(res, 400, 'Файл не загружен');
    const originalName = displayName(file);
    if (path.extname(originalName).toLowerCase() !== '.pdf') {
      try { fs.unlinkSync(file.path); } catch {}
      return fail(res, 400, 'Ожидается PDF-файл');
    }

    const { jobDir } = prepareJobDir(originalName);
    const originalBase = path.basename(originalName, '.pdf');
    try {
      const buf = await pdfToXlsxBuffer(file.path);
      const outPath = path.join(jobDir, `${originalBase}.xlsx`);
      fs.writeFileSync(outPath, buf);
      const job = registerJob(outPath, `${originalBase}.xlsx`, req.user!.id);
      res.json({ success: true, data: jobResponse(job) });
    } catch (e: any) {
      try { fs.rmSync(jobDir, { recursive: true, force: true }); } catch {}
      console.error('pdfToXlsx error:', e);
      return fail(res, 500, 'Не удалось извлечь таблицы из PDF');
    } finally {
      // input copy no longer needed
      try { fs.unlinkSync(file.path); } catch {}
    }
  } catch (error) {
    if (req.file?.path) { try { fs.unlinkSync(req.file.path); } catch {} }
    console.error('pdfToXlsx error:', error);
    return fail(res, 500, 'Ошибка сервера');
  }
};

/** POST /api/converter/pdf-to-pptx — страницы PDF → слайды (pdfjs + pptxgenjs; Draw не экспортирует PPTX) */
export const pdfToPptx = async (req: AuthRequest, res: Response) => {
  try {
    const file = req.file;
    if (!file) return fail(res, 400, 'Файл не загружен');
    const originalName = displayName(file);
    if (path.extname(originalName).toLowerCase() !== '.pdf') {
      try { fs.unlinkSync(file.path); } catch {}
      return fail(res, 400, 'Ожидается PDF-файл');
    }

    const { jobDir } = prepareJobDir(originalName);
    const originalBase = path.basename(originalName, '.pdf');
    try {
      const data = new Uint8Array(fs.readFileSync(file.path));
      const buf = await pdfToPptxBuffer(data);
      const outPath = path.join(jobDir, `${originalBase}.pptx`);
      fs.writeFileSync(outPath, buf);
      const job = registerJob(outPath, `${originalBase}.pptx`, req.user!.id);
      res.json({ success: true, data: jobResponse(job) });
    } catch (e: any) {
      try { fs.rmSync(jobDir, { recursive: true, force: true }); } catch {}
      if (e?.message === 'PDF_NO_TEXT') return fail(res, 400, 'PDF не содержит текстового слоя (возможно, скан) — извлечь текст нельзя');
      console.error('pdfToPptx error:', e);
      return fail(res, 500, 'Ошибка конвертации в PowerPoint');
    } finally {
      try { fs.unlinkSync(file.path); } catch {}
    }
  } catch (error) {
    if (req.file?.path) { try { fs.unlinkSync(req.file.path); } catch {} }
    console.error('pdfToPptx error:', error);
    return fail(res, 500, 'Ошибка сервера');
  }
};

/** POST /api/converter/protect-pdf — encrypt PDF with a user password (qpdf, AES-256) */
export const protectPdf = async (req: AuthRequest, res: Response) => {
  let jobDir: string | null = null;
  try {
    const file = req.file;
    const password = (req.body?.password || '').trim();
    if (!file) return fail(res, 400, 'Файл не загружен');
    const originalName = displayName(file);
    if (path.extname(originalName).toLowerCase() !== '.pdf') {
      // Remove the multer temp file — converter uploads must not linger in /uploads
      try { fs.unlinkSync(file.path); } catch {}
      return fail(res, 400, 'Ожидается PDF-файл');
    }
    if (password.length < 4) {
      try { fs.unlinkSync(file.path); } catch {}
      return fail(res, 400, 'Пароль должен быть не короче 4 символов');
    }

    const prepared = prepareJobDir(originalName);
    jobDir = prepared.jobDir;
    moveFile(file.path, prepared.inputPath);
    const originalBase = path.basename(originalName, '.pdf');
    const outPath = path.join(jobDir, `${originalBase}.pdf`);

    await new Promise<void>((resolve, reject) => {
      // qpdf --encrypt <user-pw> <owner-pw> 256 -- in out
      // Password goes as argv — execFile is safe from shell injection, but
      // error messages may echo argv, so never log `e` itself below.
      execFile('qpdf', [
        '--encrypt', password, password, '256', '--',
        prepared.inputPath, outPath,
      ], { timeout: 30_000 }, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    const job = registerJob(outPath, `${originalBase}_protected.pdf`, req.user!.id);
    res.json({ success: true, data: jobResponse(job) });
  } catch (e: any) {
    if (req.file?.path) { try { fs.unlinkSync(req.file.path); } catch {} }
    // Cleanup ONLY the job dir — never derive from req.file.path (it points into shared /uploads)
    if (jobDir) {
      try { fs.rmSync(jobDir, { recursive: true, force: true }); } catch {}
    }
    if (e?.code === 'ENOENT') return fail(res, 503, 'qpdf не установлен на сервере');
    // Do not log `e` — execFile error embeds argv including the password
    console.error('protectPdf error:', e?.code || 'unknown');
    return fail(res, 500, 'Не удалось защитить PDF паролем');
  }
};

/** GET /api/converter/download/:jobId */
export const downloadJob = async (req: AuthRequest, res: Response) => {
  try {
    const job = getJob(req.params.jobId);
    if (!job) return fail(res, 404, 'Файл не найден или устарел');
    // Ownership check — a jobId leaked via history/URL must not expose another user's file
    if (job.userId !== req.user!.id) return fail(res, 403, 'Нет доступа к этому файлу');
    if (!fs.existsSync(job.filePath)) {
      removeJob(job.jobId);
      return fail(res, 404, 'Файл не найден или устарел');
    }

    // Stream the file but KEEP the job — allow re-download / ZIP until TTL sweep (1h)
    res.download(job.filePath, job.originalName, (err) => {
      if (err) console.error('download error:', err);
    });
  } catch (error) {
    console.error('downloadJob error:', error);
    return fail(res, 500, 'Ошибка сервера');
  }
};
