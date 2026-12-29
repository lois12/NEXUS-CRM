import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Upload,
  X,
  ZoomIn,
  Calendar as CalendarIcon,
  Trash2,
  FileText,
  Timer,
  Send,
} from 'lucide-react';
import type { ContentPost, SocialPlatform, ContentStatus } from '../../types';
import RichEditor from '../ui/RichEditor';
import PostComments from './PostComments';
import {
  ALL_PLATFORMS,
  PLATFORM_CONFIG,
  PRIMARY_STATUSES,
  STATUS_CONFIG,
  formatLocalDate,
  getPostPlatforms,
  stripHtml,
} from './contentHelpers';

export const CONTENT_DRAFT_KEY = 'nexus_content_draft';

export interface PostFormValues {
  title: string;
  content: string;
  platforms: SocialPlatform[];
  status: ContentStatus;
  scheduledDate: string;
}

interface SavedDraft {
  form: PostFormValues;
  ts: number;
}

export function readContentDraft(): SavedDraft | null {
  try {
    const raw = localStorage.getItem(CONTENT_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.form || typeof parsed.form.title !== 'string') return null;
    return parsed as SavedDraft;
  } catch {
    return null;
  }
}

export function clearContentDraft(): void {
  try {
    localStorage.removeItem(CONTENT_DRAFT_KEY);
  } catch { /* ignore */ }
}

interface PostEditorModalProps {
  isOpen: boolean;
  editingPost: ContentPost | null;
  duplicateFrom?: ContentPost | null;
  initialDate?: string;
  canEdit: boolean;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    form: PostFormValues;
    coverFile: File | null;
    coverRemoved: boolean;
  }) => Promise<void>;
}

function buildQuickDate(offsetDays: number, hour: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, 0, 0, 0);
  return formatLocalDate(d);
}

export default function PostEditorModal({
  isOpen,
  editingPost,
  duplicateFrom = null,
  initialDate,
  canEdit,
  isSaving,
  onClose,
  onSubmit,
}: PostEditorModalProps) {
  const [form, setForm] = useState<PostFormValues>({
    title: '',
    content: '',
    platforms: ['telegram'],
    status: 'черновик',
    scheduledDate: '',
  });
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [coverPreview, setCoverPreview] = useState<string>('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverRemoved, setCoverRemoved] = useState(false);
  const [zoomCover, setZoomCover] = useState(false);
  const [dragOverCover, setDragOverCover] = useState(false);
  const [coverError, setCoverError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string>('');

  // Initialize form when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setCoverError('');
    setCoverFile(null);
    setCoverRemoved(false);
    setZoomCover(false);

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = '';
    }

    if (editingPost) {
      setRestoredDraft(false);
      setForm({
        title: editingPost.title || '',
        content: editingPost.content || '',
        platforms: getPostPlatforms(editingPost),
        status: (editingPost.status as ContentStatus) || 'черновик',
        scheduledDate: editingPost.scheduledDate ? String(editingPost.scheduledDate).replace(' ', 'T').slice(0, 16) : '',
      });
      setCoverPreview(editingPost.imageUrl || '');
    } else if (duplicateFrom) {
      setRestoredDraft(false);
      setForm({
        title: `${duplicateFrom.title} (копия)`,
        content: duplicateFrom.content || '',
        platforms: getPostPlatforms(duplicateFrom),
        status: 'черновик',
        scheduledDate: initialDate !== undefined ? initialDate : (duplicateFrom.scheduledDate ? String(duplicateFrom.scheduledDate).replace(' ', 'T').slice(0, 16) : ''),
      });
      setCoverPreview('');
    } else {
      const draft = readContentDraft();
      const hasDraftText = draft && (draft.form.title.trim() || stripHtml(draft.form.content).trim());
      if (hasDraftText) {
        setRestoredDraft(true);
        setForm({
          title: draft.form.title,
          content: draft.form.content,
          platforms: draft.form.platforms?.length ? draft.form.platforms : ['telegram'],
          status: draft.form.status || 'черновик',
          scheduledDate: initialDate !== undefined ? initialDate : (draft.form.scheduledDate || ''),
        });
      } else {
        setRestoredDraft(false);
        setForm({
          title: '',
          content: '',
          platforms: ['telegram'],
          status: initialDate ? 'запланирован' : 'черновик',
          scheduledDate: initialDate || '',
        });
      }
      setCoverPreview('');
    }
  }, [isOpen, editingPost, duplicateFrom, initialDate]);

  // Draft autosave for new posts only
  useEffect(() => {
    if (!isOpen || editingPost || duplicateFrom || !canEdit) return;
    const t = window.setTimeout(() => {
      const hasContent = form.title.trim() || stripHtml(form.content).trim();
      if (hasContent) {
        try {
          localStorage.setItem(CONTENT_DRAFT_KEY, JSON.stringify({ form, ts: Date.now() }));
        } catch { /* ignore */ }
      }
    }, 350);
    return () => window.clearTimeout(t);
  }, [isOpen, editingPost, duplicateFrom, canEdit, form]);

  // Cleanup blob URL on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const handlePickFile = (file: File) => {
    setCoverError('');
    const allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setCoverError('Поддерживаются JPG, PNG, GIF и WebP');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setCoverError('Размер файла не должен превышать 5 МБ');
      return;
    }
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setCoverFile(file);
    setCoverPreview(url);
    setCoverRemoved(false);
  };

  const handleRemoveCover = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = '';
    }
    setCoverFile(null);
    setCoverPreview('');
    setCoverRemoved(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClearDraft = () => {
    clearContentDraft();
    setRestoredDraft(false);
    setForm({
      title: '',
      content: '',
      platforms: ['telegram'],
      status: initialDate ? 'запланирован' : 'черновик',
      scheduledDate: initialDate || '',
    });
  };

  const togglePlatform = (platform: SocialPlatform) => {
    setForm((prev) => {
      const has = prev.platforms.includes(platform);
      if (has && prev.platforms.length === 1) return prev;
      return {
        ...prev,
        platforms: has ? prev.platforms.filter((p) => p !== platform) : [...prev.platforms, platform],
      };
    });
  };

  const setDatePreset = (val: string) => {
    setForm((prev) => ({
      ...prev,
      scheduledDate: val,
      status: val && prev.status === 'черновик' ? 'запланирован' : prev.status,
    }));
  };

  const textLen = stripHtml(form.content).length;

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const platforms = form.platforms.length > 0 ? form.platforms : (['telegram'] as SocialPlatform[]);
    await onSubmit({
      form: { ...form, platforms },
      coverFile,
      coverRemoved,
    });
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        className="fixed inset-0 flex items-center justify-center z-[100] p-3 sm:p-4"
        style={{ backgroundColor: 'rgba(0,0,0,0.62)', backdropFilter: 'blur(4px)' }}
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.94, opacity: 0, y: 14 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.96, opacity: 0, y: 10 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="cp-modal-panel rounded-2xl p-4 sm:p-6 w-full max-w-xl max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2
                className="text-lg sm:text-xl font-bold font-mono flex items-center gap-2"
                style={{ color: 'var(--color-text-primary)' }}
              >
                <Sparkles className="w-5 h-5" style={{ color: 'var(--color-primary)' }} />
                {!canEdit && editingPost ? 'ПРОСМОТР ПОСТА' : editingPost ? 'РЕДАКТИРОВАТЬ ПОСТ' : 'НОВЫЙ ПОСТ'}
              </h2>
              {!canEdit && (
                <p className="text-[11px] font-mono mt-1" style={{ color: 'var(--color-text-tertiary)' }}>
                  Только просмотр — нет прав на редактирование
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg transition-colors hover:bg-white/10 theme-light:hover:bg-black/5"
              style={{ color: 'var(--color-text-secondary)' }}
              aria-label="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Restored draft notice */}
          {restoredDraft && !editingPost && canEdit && (
            <div
              className="mb-4 px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs font-mono"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--color-primary) 10%, transparent)',
                border: '1px solid color-mix(in srgb, var(--color-primary) 28%, transparent)',
                color: 'var(--color-text-primary)',
              }}
            >
              <span className="flex items-center gap-2">
                <FileText className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
                Восстановлен несохранённый черновик
              </span>
              <button
                type="button"
                onClick={handleClearDraft}
                className="px-2 py-1 rounded-md text-[11px] font-semibold transition-colors hover:bg-white/10 theme-light:hover:bg-black/5"
                style={{ color: 'var(--color-danger)' }}
              >
                Очистить
              </button>
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-4">
            {/* Title */}
            <div>
              <label className="block text-xs font-mono font-semibold mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>
                Заголовок
              </label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="О чём публикация?"
                className="w-full px-3.5 py-2.5 rounded-xl cp-field text-sm disabled:opacity-60"
                required
                disabled={!canEdit}
              />
            </div>

            {/* Content */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-mono font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                  Текст поста
                </label>
                <span className="text-[10px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                  {textLen} симв.
                </span>
              </div>
              {canEdit ? (
                <RichEditor
                  content={form.content}
                  onChange={(html) => setForm((prev) => ({ ...prev, content: html }))}
                  placeholder="Введите текст публикации..."
                />
              ) : (
                <div
                  className="w-full px-3.5 py-2.5 rounded-xl cp-field text-sm leading-relaxed"
                  style={{ color: 'var(--color-text-primary)' }}
                  dangerouslySetInnerHTML={{ __html: form.content }}
                />
              )}
            </div>

            {/* Platforms */}
            <div>
              <label className="block text-xs font-mono font-semibold mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>
                Площадки
              </label>
              <div className={`flex flex-wrap gap-2 ${!canEdit ? 'opacity-60 pointer-events-none' : ''}`}>
                {ALL_PLATFORMS.map((platform) => {
                  const cfg = PLATFORM_CONFIG[platform];
                  const selected = form.platforms.includes(platform);
                  return (
                    <button
                      key={platform}
                      type="button"
                      onClick={() => togglePlatform(platform)}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-mono font-semibold transition-[background-color,border-color,color,transform] duration-150 nx-press border"
                      style={{
                        background: selected ? cfg.gradient : 'transparent',
                        color: selected ? '#fff' : 'var(--color-text-secondary)',
                        borderColor: selected ? 'transparent' : 'color-mix(in srgb, var(--color-border) 55%, transparent)',
                      }}
                    >
                      {cfg.icon}
                      <span>{cfg.label}</span>
                      {selected && <span className="text-[10px]">✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Status segmented picker */}
            <div>
              <label className="block text-xs font-mono font-semibold mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>
                Статус
              </label>
              <div className={`grid grid-cols-3 gap-1.5 p-1 rounded-xl cp-segmented ${!canEdit ? 'opacity-60 pointer-events-none' : ''}`}>
                {PRIMARY_STATUSES.map((st) => {
                  const meta = STATUS_CONFIG[st];
                  const active = form.status === st;
                  const Icon = st === 'черновик' ? FileText : st === 'запланирован' ? Timer : Send;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, status: st }))}
                      className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer"
                      style={
                        active
                          ? {
                              backgroundColor: `color-mix(in srgb, ${meta.color} 18%, transparent)`,
                              color: meta.color,
                              border: `1px solid color-mix(in srgb, ${meta.color} 40%, transparent)`,
                            }
                          : {
                              color: 'var(--color-text-secondary)',
                              border: '1px solid transparent',
                            }
                      }
                    >
                      <Icon className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="truncate">{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scheduled date + quick presets */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-mono font-semibold flex items-center gap-1.5" style={{ color: 'var(--color-text-secondary)' }}>
                  <CalendarIcon className="w-3.5 h-3.5" style={{ color: 'var(--color-primary)' }} />
                  Дата и время публикации
                </label>
                {canEdit && (
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDatePreset(buildQuickDate(0, 12))}
                      className="px-2 py-0.5 rounded-md text-[10px] font-mono cp-preset-btn"
                    >
                      Сегодня 12:00
                    </button>
                    <button
                      type="button"
                      onClick={() => setDatePreset(buildQuickDate(1, 10))}
                      className="px-2 py-0.5 rounded-md text-[10px] font-mono cp-preset-btn"
                    >
                      Завтра 10:00
                    </button>
                    <button
                      type="button"
                      onClick={() => setDatePreset('')}
                      className="px-2 py-0.5 rounded-md text-[10px] font-mono cp-preset-btn"
                    >
                      Без даты
                    </button>
                  </div>
                )}
              </div>
              <input
                type="datetime-local"
                value={form.scheduledDate}
                onChange={(e) => setForm((prev) => ({ ...prev, scheduledDate: e.target.value }))}
                disabled={!canEdit}
                className="w-full px-3.5 py-2.5 rounded-xl cp-field text-sm disabled:opacity-60"
              />
            </div>

            {/* Cover Image — honest single cover with real remove/replace */}
            <div>
              <label className="block text-xs font-mono font-semibold mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>
                Обложка поста
              </label>

              {coverPreview ? (
                <div className="relative rounded-xl overflow-hidden border cp-subborder group">
                  <div className="aspect-[16/9] max-h-52 w-full bg-black/20 flex items-center justify-center overflow-hidden">
                    <img
                      src={coverPreview}
                      alt="Обложка поста"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setZoomCover(true)}
                      className="px-3 py-2 rounded-lg bg-white/20 text-white hover:bg-white/30 text-xs font-mono flex items-center gap-1.5"
                    >
                      <ZoomIn className="w-3.5 h-3.5" /> Увеличить
                    </button>
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-2 rounded-lg bg-white/20 text-white hover:bg-white/30 text-xs font-mono flex items-center gap-1.5"
                        >
                          <Upload className="w-3.5 h-3.5" /> Заменить
                        </button>
                        <button
                          type="button"
                          onClick={handleRemoveCover}
                          className="px-3 py-2 rounded-lg bg-red-500/75 text-white hover:bg-red-500 text-xs font-mono flex items-center gap-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Удалить
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : canEdit ? (
                <div
                  onDragOver={(e) => { e.preventDefault(); setDragOverCover(true); }}
                  onDragLeave={() => setDragOverCover(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverCover(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) handlePickFile(f);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-xl border border-dashed px-4 py-5 text-center cursor-pointer transition-colors"
                  style={{
                    borderColor: dragOverCover
                      ? 'var(--color-primary)'
                      : 'color-mix(in srgb, var(--color-border) 65%, transparent)',
                    backgroundColor: dragOverCover
                      ? 'color-mix(in srgb, var(--color-primary) 10%, transparent)'
                      : 'transparent',
                  }}
                >
                  <Upload className="w-6 h-6 mx-auto mb-1.5" style={{ color: 'var(--color-text-tertiary)' }} />
                  <p className="text-xs font-mono" style={{ color: 'var(--color-text-secondary)' }}>
                    Перетащите обложку или нажмите для выбора
                  </p>
                  <p className="text-[10px] font-mono mt-0.5" style={{ color: 'var(--color-text-tertiary)' }}>
                    JPG, PNG, GIF, WebP · до 5 МБ
                  </p>
                </div>
              ) : (
                <p className="text-xs font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                  Обложка не прикреплена
                </p>
              )}

              {coverError && (
                <p className="text-xs font-mono mt-1.5" style={{ color: 'var(--color-danger)' }}>
                  {coverError}
                </p>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handlePickFile(f);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>

            {/* Actions */}
            <div className="flex gap-2.5 pt-3 border-t cp-subborder">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 px-4 min-h-[44px] rounded-xl font-mono text-xs font-semibold transition-colors nx-press cp-ghost-btn"
              >
                {canEdit ? 'ОТМЕНА' : 'ЗАКРЫТЬ'}
              </button>
              {canEdit && (
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 py-2.5 px-4 min-h-[44px] rounded-xl font-mono text-xs font-bold transition-opacity disabled:opacity-50 nx-press"
                  style={{ backgroundColor: 'var(--color-primary)', color: '#000' }}
                >
                  {isSaving ? 'СОХРАНЕНИЕ...' : editingPost ? 'СОХРАНИТЬ' : 'СОЗДАТЬ ПОСТ'}
                </button>
              )}
            </div>
          </form>

          {/* Comments when editing existing post */}
          {editingPost && (
            <div className="mt-5 pt-4 border-t cp-subborder">
              <PostComments postId={editingPost.id} />
            </div>
          )}
        </motion.div>

        {/* Cover zoom */}
        {zoomCover && coverPreview && (
          <div
            className="fixed inset-0 z-[160] bg-black/85 flex items-center justify-center p-4"
            onClick={(e) => { e.stopPropagation(); setZoomCover(false); }}
          >
            <img src={coverPreview} alt="Обложка" className="max-w-full max-h-[85vh] rounded-xl object-contain" />
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
