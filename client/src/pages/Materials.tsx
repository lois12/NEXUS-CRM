import { useState, useEffect, useRef, useCallback } from 'react';
import SmartImage from '../components/ui/SmartImage';
import { motion, AnimatePresence } from 'framer-motion';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import { useDebounce } from '../hooks/useDebounce';
import {
  Upload, FolderOpen, File, Image, Video, Music, FileText,
  Trash, Download, Search, Grid, List, Folder, Link,
  Sliders, Send, X, MessageCircle, CheckCircle, AlertCircle,
} from 'lucide-react';
import { Material, MaterialType, ChatConversation } from '../types';
import { materialsApi, chatApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { isManager } from '../utils/permissions';
import { showToast, useNexusConfirm, ConfirmModal } from '../components/ui/NexusModal';
import EmptyState from '../components/ui/EmptyState';
import { formatDateKR } from '../utils/timezone';
import { SkeletonGrid, SkeletonHeader } from '../components/ui/Skeleton';
import { hasCached } from '../utils/pageCache';
import { useCachedState } from '../hooks/useCachedState';
import { CRUMB_RESET_EVENT, emitCrumbDetail } from '../utils/breadcrumbs';

interface UploadItem {
  id: string;
  name: string;
  size: number;
  progress: number;
  status: 'uploading' | 'done' | 'error';
  error?: string;
}

const typeIcons: Record<MaterialType, typeof File> = {
  image: Image, document: FileText, video: Video, audio: Music, other: File,
};

const typeColors: Record<MaterialType, string> = {
  image: 'text-pink-400', document: 'text-blue-400', video: 'text-red-400',
  audio: 'text-purple-400', other: 'text-gray-400',
};

const GRID_PRESETS = [
  { label: 'XS', cols: 'grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8', imgH: 'h-20', textSize: 'text-[10px]' },
  { label: 'S', cols: 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6', imgH: 'h-28', textSize: 'text-xs' },
  { label: 'M', cols: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4', imgH: 'h-32', textSize: 'text-sm' },
  { label: 'L', cols: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3', imgH: 'h-44', textSize: 'text-sm' },
  { label: 'XL', cols: 'grid-cols-1 sm:grid-cols-2', imgH: 'h-56', textSize: 'text-base' },
];

export default function Materials() {
  const { user } = useAuth();
  const isUserManager = isManager(user);
  const canManageMaterial = useCallback(
    (m: Material) => isUserManager || (!!user?.id && m.uploadedBy === user.id),
    [isUserManager, user?.id]
  );
  const [materials, setMaterials] = useCachedState<Material[]>('materials:list', []);
  const [isLoading, setIsLoading] = useState(() => !hasCached('materials:list'));
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearch = useDebounce(searchQuery, 300);
  const [filterType, setFilterType] = useState<MaterialType | 'all'>('all');
  const [currentFolder, setCurrentFolder] = useState('');
  const [uploadQueue, setUploadQueue] = useState<UploadItem[]>([]);
  const [showUploadPanel, setShowUploadPanel] = useState(false);
  const [gridSize, setGridSize] = useState(() => {
    const saved = localStorage.getItem('nexus_materials_grid');
    const parsed = saved !== null ? parseInt(saved, 10) : 2;
    return Number.isInteger(parsed) && parsed >= 0 && parsed < GRID_PRESETS.length ? parsed : 2;
  });
  const [sendModal, setSendModal] = useState<Material | null>(null);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [selectedConv, setSelectedConv] = useState<ChatConversation | null>(null);
  const [caption, setCaption] = useState('');
  const [sending, setSending] = useState(false);
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const dragMaterialId = useRef<string | null>(null);
  const internalDragRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const { confirmState, showConfirm, closeConfirm } = useNexusConfirm();
  const [listRef] = useAutoAnimate({ duration: 200 });

  const preset = GRID_PRESETS[gridSize] || GRID_PRESETS[2];

  useEffect(() => { fetchMaterials(); }, []);
  useEffect(() => { localStorage.setItem('nexus_materials_grid', String(gridSize)); }, [gridSize]);
  useEffect(() => { setVisibleCount(48); }, [debouncedSearch, filterType, currentFolder, viewMode]);

  useEffect(() => {
    const onReset = () => setCurrentFolder('');
    window.addEventListener(CRUMB_RESET_EVENT, onReset);
    return () => window.removeEventListener(CRUMB_RESET_EVENT, onReset);
  }, []);

  useEffect(() => {
    emitCrumbDetail('/materials', currentFolder || null);
    return () => emitCrumbDetail('/materials', null);
  }, [currentFolder]);

  const fetchMaterials = async () => {
    try {
      const response = await materialsApi.getAll();
      if (response.success && response.data) setMaterials(response.data);
    } catch (e) { console.error(e); }
    finally { setIsLoading(false); }
  };

  const processUpload = async (files: FileList | File[]) => {
    const fileArray = Array.from(files);
    if (!fileArray.length) return;

    const items: UploadItem[] = fileArray.map((f, i) => ({
      id: `${Date.now()}-${i}`, name: f.name, size: f.size, progress: 0, status: 'uploading' as const,
    }));
    setUploadQueue(items);
    setShowUploadPanel(true);

    let succeeded = 0;
    let failed = 0;
    let lastError = '';
    for (let i = 0; i < fileArray.length; i++) {
      try {
        await materialsApi.upload(fileArray[i], currentFolder);
        succeeded++;
        setUploadQueue(prev => prev.map(item => item.id === items[i].id ? { ...item, progress: 100, status: 'done' } : item));
      } catch (err: any) {
        failed++;
        const errMsg = err?.response?.data?.error || err?.message || 'Ошибка';
        lastError = errMsg;
        setUploadQueue(prev => prev.map(item => item.id === items[i].id ? { ...item, status: 'error', error: errMsg } : item));
      }
    }
    if (succeeded > 0) fetchMaterials();
    if (failed === 0) {
      showToast(`Загружено: ${succeeded} файлов`, 'success');
    } else if (succeeded > 0) {
      showToast(`Загружено: ${succeeded} из ${fileArray.length}, ошибок: ${failed}`, 'warning');
    } else {
      showToast(lastError || 'Ошибка загрузки файлов', 'error');
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length) return;
    await processUpload(files);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Drag-drop upload zone
  const [dragOverMain, setDragOverMain] = useState(false);
  const handleMainDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    if (!internalDragRef.current && e.dataTransfer.types.includes('Files')) setDragOverMain(true);
  }, []);
  const handleMainDragLeave = useCallback((e: React.DragEvent) => {
    if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDragOverMain(false);
  }, []);
  const handleMainDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOverMain(false);
    if (e.dataTransfer.files.length) await processUpload(e.dataTransfer.files);
  }, [processUpload]);

  const handleDelete = (id: string) => {
    showConfirm('УДАЛИТЬ МАТЕРИАЛ?', 'Это действие нельзя отменить.', async () => {
      try { await materialsApi.delete(id); showToast('Удалено', 'success'); fetchMaterials(); }
      catch { showToast('Ошибка удаления', 'error'); }
    });
  };

  const handleCopyLink = async (material: Material) => {
    const fullUrl = `${window.location.origin}${material.url}`;
    try { await navigator.clipboard.writeText(fullUrl); showToast('Скопировано', 'success'); }
    catch { showToast('Ошибка', 'error'); }
  };

  const openSendModal = async (material: Material) => {
    setSendModal(material);
    setSelectedConv(null);
    setCaption('');
    try {
      const res = await chatApi.getConversations();
      if (res.success && res.data) setConversations(res.data);
    } catch {}
  };

  const handleSendToChat = async () => {
    if (!sendModal || !selectedConv) return;
    setSending(true);
    try {
      await chatApi.sendMessage(selectedConv.id, {
        content: sendModal.url,
        type: sendModal.type === 'image' ? 'image' : 'file',
        caption: caption.trim() || undefined,
      });
      showToast('Отправлено в чат', 'success');
      setSendModal(null);
    } catch { showToast('Ошибка отправки', 'error'); }
    finally { setSending(false); }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const filteredMaterials = materials.filter(m => {
    if (filterType !== 'all' && m.type !== filterType) return false;
    if (debouncedSearch && !m.name.toLowerCase().includes(debouncedSearch.toLowerCase())) return false;
    if (currentFolder && m.folder !== currentFolder) return false;
    return true;
  });

  // Weak-PC: don't render 200+ cards at once
  const [visibleCount, setVisibleCount] = useState(48);
  const visibleMaterials = filteredMaterials.slice(0, visibleCount);

  const folders = [...new Set(materials.map(m => m.folder).filter(Boolean))] as string[];

  // Drag-and-drop: move file to folder
  const handleFileDragStart = useCallback((e: React.DragEvent, materialId: string) => {
    const material = materials.find(m => m.id === materialId);
    internalDragRef.current = true;
    dragMaterialId.current = materialId;
    e.dataTransfer.effectAllowed = canManageMaterial(material as Material) ? 'copyMove' : 'copy';
    e.dataTransfer.setData('text/plain', materialId);
    // Set material data for cross-component drag (e.g. into ChatWidget)
    if (material) {
      e.dataTransfer.setData('application/x-nexus-material', JSON.stringify({
        url: material.url, name: material.name, type: material.type === 'image' ? 'image' : 'file',
      }));
    }
    (e.target as HTMLElement).style.opacity = '0.4';
  }, [materials, canManageMaterial]);

  const handleFileDragEnd = useCallback((e: React.DragEvent) => {
    (e.target as HTMLElement).style.opacity = '1';
    internalDragRef.current = false;
    dragMaterialId.current = null;
    setDragOverFolder(null);
  }, []);

  const handleFolderDragOver = useCallback((e: React.DragEvent, folder: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverFolder(folder);
  }, []);

  const handleFolderDrop = useCallback(async (e: React.DragEvent, folder: string) => {
    e.preventDefault();
    setDragOverFolder(null);
    if (!dragMaterialId.current) return;
    const materialId = dragMaterialId.current;
    dragMaterialId.current = null;
    const material = materials.find(m => m.id === materialId);
    if (material && !canManageMaterial(material)) return;
    try {
      await materialsApi.update(materialId, { folder });
      showToast(`Перемещено в "${folder}"`, 'success');
      fetchMaterials();
    } catch { showToast('Ошибка перемещения', 'error'); }
  }, [fetchMaterials, materials, canManageMaterial]);

  // Custom empty folders (persisted)
  const [customFolders, setCustomFolders] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('nexus_mat_folders') || '[]'); } catch { return []; }
  });
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const allFolders = [...new Set([...folders, ...customFolders])];

  const addFolder = () => {
    const name = newFolderName.trim();
    if (!name) return;
    const next = [...new Set([...customFolders, name])];
    setCustomFolders(next);
    localStorage.setItem('nexus_mat_folders', JSON.stringify(next));
    setShowNewFolder(false);
    setNewFolderName('');
    setCurrentFolder(name);
    showToast(`Папка "${name}" создана`, 'success');
  };

  const [zoom, setZoom] = useState<Material | null>(null);

  // Context menu
  const [ctx, setCtx] = useState<{ x: number; y: number; material: Material } | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);

  const closeCtx = useCallback(() => { setCtx(null); setMoveOpen(false); }, []);

  const shareUrls = (material: Material) => {
    const abs = `${window.location.origin}${material.url}`;
    return {
      telegram: `https://t.me/share/url?url=${encodeURIComponent(abs)}&text=${encodeURIComponent(material.name)}`,
      max: `https://max.ru/share?text=${encodeURIComponent(material.name + ' ' + abs)}`,
    };
  };

  const moveTo = async (folder: string) => {
    if (!ctx || !canManageMaterial(ctx.material)) return;
    try {
      await materialsApi.update(ctx.material.id, { folder: folder || null as any });
      showToast(folder ? `Перемещено в "${folder}"` : 'Убрано из папок', 'success');
      fetchMaterials();
    } catch { showToast('Ошибка', 'error'); }
    closeCtx();
  };

  if (isLoading) return <div className="p-6 space-y-6"><SkeletonHeader /><SkeletonGrid count={12} /></div>;

  return (
    <div className="space-y-6 cyber-grid">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold font-mono neon-text flex items-center gap-3" style={{ color: 'var(--color-primary)' }}>
            <FolderOpen className="w-7 h-7 md:w-8 md:h-8" /> ХРАНИЛИЩЕ
          </h1>
          <p className="nx-eyebrow mt-2">// УПРАВЛЕНИЕ ФАЙЛАМИ И МЕДИА</p>
        </div>
        <motion.button
          onClick={() => fileInputRef.current?.click()} disabled={uploadQueue.some(u => u.status === 'uploading')}
          className="flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl font-mono text-xs nx-press self-start sm:self-auto"
          style={{ backgroundColor: 'var(--color-primary)', color: '#000' }}>
          <Upload className="w-4 h-4" /> {uploadQueue.some(u => u.status === 'uploading') ? 'ЗАГРУЗКА…' : 'ЗАГРУЗИТЬ'}
        </motion.button>
        <input ref={fileInputRef} type="file" multiple onChange={handleUpload} className="hidden" />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-4 items-center">
        <div className="flex-1 min-w-[200px]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
            <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
              placeholder="Поиск..." className="w-full pl-10 pr-4 py-2 bg-white/5 border border-white/10 rounded-lg text-gray-200 placeholder-gray-500 [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]" />
          </div>
        </div>

        <select value={filterType} onChange={e => setFilterType(e.target.value as any)}
          className="bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-gray-200 [box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)]">
          <option value="all">Все типы</option>
          <option value="image">Изображения</option>
          <option value="document">Документы</option>
          <option value="video">Видео</option>
          <option value="audio">Аудио</option>
        </select>

        {/* Grid size slider */}
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4" style={{ color: '#5a5a70' }} />
          <div className="flex gap-1">
            {GRID_PRESETS.map((p, i) => (
              <button key={p.label} onClick={() => setGridSize(i)}
                className="px-2 py-1 rounded text-[10px] font-mono nx-press"
                style={gridSize === i
                  ? { background: 'var(--color-primary)', color: '#000' }
                  : { color: '#5a5a70', background: 'rgba(255,255,255,0.03)' }}>
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-2">
          <button onClick={() => setViewMode('grid')}
            className={`p-2 rounded-lg transition-colors nx-press ${viewMode === 'grid' ? 'glass-accent' : 'bg-white/5 text-gray-400'}`} aria-label="Сетка">
            <Grid className="w-5 h-5" style={viewMode === 'grid' ? { color: 'var(--color-primary)' } : {}} />
          </button>
          <button onClick={() => setViewMode('list')}
            className={`p-2 rounded-lg transition-colors nx-press ${viewMode === 'list' ? 'glass-accent' : 'bg-white/5 text-gray-400'}`} aria-label="Список">
            <List className="w-5 h-5" style={viewMode === 'list' ? { color: 'var(--color-primary)' } : {}} />
          </button>
        </div>
      </div>

      {/* Folders */}
      <div className="flex flex-wrap gap-2 items-center">
        <button onClick={() => setCurrentFolder('')}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors nx-press ${!currentFolder ? 'glass-accent' : 'bg-white/5 text-gray-400'}`}
          style={!currentFolder ? { color: 'var(--color-primary)' } : {}}>
          <FolderOpen className="w-4 h-4" /> Все файлы
        </button>
        {allFolders.map(f => (
          <button key={f} onClick={() => setCurrentFolder(f)}
            onDragOver={(e) => handleFolderDragOver(e, f)}
            onDragLeave={() => setDragOverFolder(null)}
            onDrop={(e) => handleFolderDrop(e, f)}
            className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors nx-press ${currentFolder === f ? 'glass-accent' : 'bg-white/5 text-gray-400'} ${dragOverFolder === f ? 'ring-2 ring-green-500/50' : ''}`}
            style={currentFolder === f ? { color: 'var(--color-primary)' } : {}}>
            <Folder className="w-4 h-4" /> {f}
          </button>
        ))}
        {showNewFolder ? (
          <div className="flex items-center gap-1">
            <input
              autoFocus
              value={newFolderName}
              onChange={e => setNewFolderName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') addFolder(); if (e.key === 'Escape') setShowNewFolder(false); }}
              placeholder="Имя папки"
              className="px-2 py-2 rounded-lg text-sm bg-white/5 border border-white/10 text-gray-200 w-32"
            />
            <button onClick={addFolder} className="btn-primary nx-press px-2 py-2 text-[10px]">OK</button>
            <button onClick={() => setShowNewFolder(false)} className="btn-ghost nx-press px-2 py-2 text-[10px]">✕</button>
          </div>
        ) : (
          <button onClick={() => setShowNewFolder(true)} className="flex items-center gap-1 px-3 py-2 rounded-lg text-sm btn-ghost nx-press">
            + ПАПКА
          </button>
        )}
      </div>

      {/* Upload progress panel */}
      <AnimatePresence>
        {showUploadPanel && uploadQueue.length > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            className="glass rounded-2xl p-4 overflow-hidden">
            <div className="flex items-center justify-between mb-3">
              <span className="nx-eyebrow">
                // ЗАГРУЗКА ({uploadQueue.filter(u => u.status === 'done').length}/{uploadQueue.length})
              </span>
              <button onClick={() => { setShowUploadPanel(false); setUploadQueue([]); }} className="p-1 rounded hover:bg-white/10 nx-press" aria-label="Закрыть">
                <X className="w-4 h-4 text-gray-400" />
              </button>
            </div>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {uploadQueue.map(item => (
                <div key={item.id} className="flex items-center gap-3 px-3 py-2 rounded-lg" style={{ background: 'rgba(255,255,255,0.02)' }}>
                  {item.status === 'done' ? <CheckCircle className="w-4 h-4 flex-shrink-0" style={{ color: '#00ff88' }} />
                    : item.status === 'error' ? <AlertCircle className="w-4 h-4 flex-shrink-0" style={{ color: '#ff6b6b' }} />
                    : <div className="w-4 h-4 rounded-full border-2 border-t-transparent animate-spin flex-shrink-0" style={{ borderColor: 'var(--color-primary)', borderTopColor: 'transparent' }} />}
                  <span className="text-xs font-mono truncate flex-1" style={{ color: item.status === 'error' ? '#ff6b6b' : '#c0c0d0' }}>{item.name}</span>
                  <span className="text-[10px] font-mono flex-shrink-0" style={{ color: '#5a5a70' }}>
                    {item.status === 'done' ? '✓' : item.status === 'error' ? item.error : `${item.size > 0 ? (item.size / 1024).toFixed(0) + ' KB' : ''}`}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Materials Grid with drag-drop zone */}
      <div
        onDragOver={handleMainDragOver}
        onDragLeave={handleMainDragLeave}
        onDrop={handleMainDrop}
        className="relative rounded-2xl transition-all"
        style={dragOverMain ? { outline: '2px dashed var(--color-primary)', background: 'rgba(0,255,136,0.03)' } : {}}
      >
        {dragOverMain && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl pointer-events-none" style={{ background: 'rgba(0,255,136,0.05)', backdropFilter: 'blur(2px)' }}>
            <div className="flex flex-col items-center gap-2">
              <Upload className="w-10 h-10" style={{ color: 'var(--color-primary)' }} />
              <span className="text-sm font-mono font-bold" style={{ color: 'var(--color-primary)' }}>ПЕРЕТАЩИТЕ ФАЙЛЫ</span>
            </div>
          </div>
        )}
      {viewMode === 'grid' ? (
        <div
          ref={filteredMaterials.length < 60 ? listRef : undefined}
          className={`grid ${preset.cols} gap-3`}
        >
          {visibleMaterials.map(material => {
            const Icon = typeIcons[material.type];
            const thumb = (material as any).thumbnailUrl || material.url;
            return (
              <motion.div
                key={material.id}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.3 }}
                draggable
                onDragStart={(e) => handleFileDragStart(e as any, material.id)}
                onDragEnd={handleFileDragEnd as any}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMoveOpen(false);
                  setCtx({ x: e.clientX, y: e.clientY, material });
                }}
                className="nx-tile overflow-hidden group cursor-grab active:cursor-grabbing mat-card"
              >
                <div className={`flex items-center justify-center ${preset.imgH} bg-white/5`}>
                  {material.type === 'image' ? (
                    <SmartImage
                      loading="lazy"
                      decoding="async"
                      src={thumb}
                      fallbackSrc={material.url}
                      alt={material.name}
                      draggable="false"
                      className="h-full w-full object-cover select-none cursor-zoom-in"
                      onClick={() => setZoom(material)}
                    />
                  ) : (
                    <Icon className={`w-10 h-10 ${typeColors[material.type]}`} />
                  )}
                </div>
                <div className="p-2.5">
                  <h3 className={`${preset.textSize} font-medium text-gray-200 truncate`}>{material.name}</h3>
                  <p className="text-[10px] text-gray-400">{formatFileSize(material.size)}</p>
                  <div className="flex flex-wrap items-center gap-1.5 mt-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => openSendModal(material)} title="Отправить в чат" aria-label="Отправить в чат"
                      className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-lg nx-press"
                      style={{ background: 'rgba(0,255,136,0.1)', color: 'var(--color-primary)', border: '1px solid rgba(0,255,136,0.2)' }}>
                      <Send className="w-3.5 h-3.5" />
                    </button>
                    <a href={material.url} download={material.name} title="Скачать" aria-label="Скачать"
                      className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-lg bg-white/5 text-gray-400 hover:text-gray-200 nx-press">
                      <Download className="w-3.5 h-3.5" />
                    </a>
                    <button onClick={() => handleCopyLink(material)} title="Копировать ссылку" aria-label="Копировать ссылку"
                      className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-lg bg-white/5 text-gray-400 hover:text-gray-200 nx-press">
                      <Link className="w-3.5 h-3.5" />
                    </button>
                    {canManageMaterial(material) && (
                      <button onClick={() => handleDelete(material.id)} title="Удалить" aria-label="Удалить"
                        className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-lg bg-white/5 text-gray-400 hover:text-red-400 hover:bg-red-500/10 nx-press">
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <div className="glass rounded-xl overflow-x-auto view-fade">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/5">
                <th className="text-left p-4 text-sm font-medium text-gray-400">Имя</th>
                <th className="text-left p-4 text-sm font-medium text-gray-400">Тип</th>
                <th className="text-left p-4 text-sm font-medium text-gray-400">Размер</th>
                <th className="text-left p-4 text-sm font-medium text-gray-400">Дата</th>
                <th className="text-right p-4 text-sm font-medium text-gray-400">Действия</th>
              </tr>
            </thead>
            <tbody>
              {visibleMaterials.map(material => {
                const Icon = typeIcons[material.type];
                return (
                  <tr
                    key={material.id}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setMoveOpen(false);
                      setCtx({ x: e.clientX, y: e.clientY, material });
                    }}
                    className="border-b border-white/5 hover:[box-shadow:var(--depth-rim-top),var(--depth-rim-bottom)] transition-shadow duration-200"
                  >
                    <td className="p-4"><div className="flex items-center gap-3"><Icon className={`w-5 h-5 ${typeColors[material.type]}`} /><span className="text-sm text-gray-200">{material.name}</span></div></td>
                    <td className="p-4 text-sm text-gray-400 capitalize">{material.type}</td>
                    <td className="p-4 text-sm text-gray-400">{formatFileSize(material.size)}</td>
                    <td className="p-4 text-sm text-gray-400">{formatDateKR(material.createdAt)}</td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button onClick={() => openSendModal(material)} className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-lg bg-white/5 text-gray-400 hover:text-green-400 nx-press" title="Отправить в чат" aria-label="Отправить в чат">
                          <Send className="w-4 h-4" />
                        </button>
                        <a href={material.url} download={material.name} className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-lg bg-white/5 text-gray-400 hover:text-gray-200 nx-press" title="Скачать" aria-label="Скачать"><Download className="w-4 h-4" /></a>
                        <button onClick={() => handleCopyLink(material)} className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-lg bg-white/5 text-gray-400 hover:text-gray-200 nx-press" title="Копировать ссылку" aria-label="Копировать ссылку"><Link className="w-4 h-4" /></button>
                        {canManageMaterial(material) && (
                          <button onClick={() => handleDelete(material.id)} className="flex items-center justify-center p-2 min-h-[40px] min-w-[40px] rounded-lg bg-white/5 text-gray-400 hover:text-red-400 nx-press" title="Удалить" aria-label="Удалить"><Trash className="w-4 h-4" /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {visibleMaterials.length < filteredMaterials.length && (
        <div className="flex justify-center pt-2">
          <button
            onClick={() => setVisibleCount(c => c + 48)}
            className="btn-ghost nx-press"
          >
            ПОКАЗАТЬ ЕЩЁ ({filteredMaterials.length - visibleMaterials.length})
          </button>
        </div>
      )}

      </div>

      {filteredMaterials.length === 0 && (
        <EmptyState
          title={searchQuery || currentFolder || filterType !== 'all' ? 'Ничего не найдено' : 'Материалов пока нет'}
          description={searchQuery || currentFolder || filterType !== 'all' ? 'Попробуйте другой запрос или папку.' : 'Загрузите файлы — они появятся здесь и в поиске.'}
          actionLabel={!searchQuery && !currentFolder && filterType === 'all' ? 'ЗАГРУЗИТЬ ФАЙЛ' : undefined}
          onAction={!searchQuery && !currentFolder && filterType === 'all' ? () => fileInputRef.current?.click() : undefined}
        />
      )}

      {/* Send to Chat Modal */}
      <AnimatePresence>
        {sendModal && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)' }}
            onClick={() => setSendModal(null)}>
            <motion.div initial={{ scale: 0.9, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="w-full max-w-md rounded-2xl overflow-hidden" onClick={e => e.stopPropagation()}
              style={{ background: 'linear-gradient(135deg, rgba(20,20,35,0.98), rgba(10,10,20,0.99))', border: '1px solid rgba(255,255,255,0.08)', boxShadow: '0 16px 48px rgba(0,0,0,0.5)' }}>
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                <span className="text-sm font-mono font-bold" style={{ color: 'var(--color-primary)' }}>ОТПРАВИТЬ В ЧАТ</span>
                <button onClick={() => setSendModal(null)} className="p-1.5 rounded-xl hover:bg-white/5 nx-press" aria-label="Закрыть"><X className="w-4 h-4 text-gray-400" /></button>
              </div>

              {/* Preview */}
              <div className="px-5 py-3 flex items-center gap-3">
                {sendModal.type === 'image' ? (
                  <SmartImage loading="lazy" decoding="async" src={sendModal.url} alt="" draggable="false" className="w-16 h-16 rounded-lg object-cover select-none" style={{ border: '1px solid rgba(255,255,255,0.06)' }} />
                ) : (
                  <div className="w-16 h-16 rounded-lg flex items-center justify-center" style={{ background: 'rgba(0,212,255,0.1)', border: '1px solid rgba(0,212,255,0.2)' }}>
                    {(() => { const Icon = typeIcons[sendModal.type]; return <Icon className="w-8 h-8" style={{ color: '#00d4ff' }} />; })()}
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-gray-200 truncate">{sendModal.name}</p>
                  <p className="text-xs text-gray-400">{formatFileSize(sendModal.size)}</p>
                </div>
              </div>

              {/* Chat list */}
              <div className="px-5 py-2 max-h-48 overflow-y-auto">
                {selectedConv ? (
                  <div className="flex items-center gap-3 p-3 rounded-xl" style={{ background: 'rgba(0,255,136,0.05)', border: '1px solid rgba(0,255,136,0.15)' }}>
                    <MessageCircle className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                    <span className="text-sm text-gray-200 flex-1">{selectedConv.otherName}</span>
                    <button onClick={() => setSelectedConv(null)} className="text-xs text-gray-400 hover:text-gray-200 nx-press">Сменить</button>
                  </div>
                ) : (
                  <div className="space-y-1">
                    {conversations.length === 0 && <p className="text-xs text-gray-400 text-center py-4">Нет чатов</p>}
                    {conversations.map(conv => (
                      <button key={conv.id} onClick={() => setSelectedConv(conv)}
                        className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-white/[0.03] transition-colors text-left nx-press">
                        <MessageCircle className="w-4 h-4 text-gray-400" />
                        <div className="flex-1 min-w-0">
                          <span className="text-sm text-gray-200 truncate block">{conv.otherName}</span>
                          {conv.isGroup && <span className="text-[10px] text-gray-400">{conv.memberCount} участн.</span>}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Caption */}
              <div className="px-5 py-3">
                <input type="text" value={caption} onChange={e => setCaption(e.target.value)} placeholder="Подпись (необязательно)..."
                  className="w-full px-4 py-2.5 rounded-xl text-sm outline-none"
                  style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.06)', color: '#e0e0e0' }}
                  onKeyDown={e => e.key === 'Enter' && handleSendToChat()} />
              </div>

              {/* Send button */}
              <div className="px-5 pb-5">
                <button onClick={handleSendToChat} disabled={!selectedConv || sending}
                  className="w-full py-3 rounded-xl font-mono text-sm font-bold transition-all disabled:opacity-30 nx-press"
                  style={{ background: 'linear-gradient(135deg, var(--color-primary), var(--color-secondary))', color: '#000' }}>
                  {sending ? 'Отправка...' : 'ОТПРАВИТЬ'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>


      {/* Image zoom lightbox */}
      {zoom && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.88)', backdropFilter: 'blur(8px)' }}
          onClick={() => setZoom(null)}
        >
          <button
            onClick={() => setZoom(null)}
            className="absolute top-4 right-4 p-2 rounded-lg bg-white/10 text-gray-300 hover:text-white z-10 nx-press"
            aria-label="Закрыть"
          >
            <X className="w-5 h-5" />
          </button>
          <motion.img
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            src={zoom.url}
            alt={zoom.name}
            className="max-w-full max-h-[85vh] object-contain rounded-xl select-none"
            style={{ boxShadow: '0 24px 80px rgba(0,0,0,0.6)' }}
            onClick={(e) => e.stopPropagation()}
          />
          <div className="absolute bottom-6 left-0 right-0 text-center">
            <p className="font-mono text-xs text-gray-400">{zoom.name}</p>
          </div>
        </div>
      )}

      {/* Context menu (ПКМ) */}
      {ctx && (
        <>
          <div className="fixed inset-0 z-[90]" onClick={closeCtx} onContextMenu={(e) => { e.preventDefault(); closeCtx(); }} />
          <div
            className="fixed z-[95] w-52 rounded-xl overflow-hidden py-1"
            style={{
              left: Math.min(ctx.x, window.innerWidth - 220),
              top: Math.min(ctx.y, window.innerHeight - 280),
              background: 'linear-gradient(160deg, rgba(16,20,28,0.98), rgba(10,12,18,0.99))',
              border: '1px solid rgba(255,255,255,0.12)',
              boxShadow: '0 18px 50px rgba(0,0,0,0.55)',
            }}
          >
            {canManageMaterial(ctx.material) && (
              <>
                <button
                  onClick={() => setMoveOpen(v => !v)}
                  className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left text-xs font-mono text-gray-200 hover:bg-white/[0.06] nx-press"
                >
                  <Folder className="w-3.5 h-3.5" /> Перенести в… {moveOpen ? '▴' : '▾'}
                </button>
                {moveOpen && (
                  <div className="py-1 border-t border-white/5">
                    <button onClick={() => moveTo('')} className="w-full text-left px-5 py-1.5 text-[11px] font-mono text-gray-400 hover:text-gray-200 hover:bg-white/[0.05] nx-press">
                      — без папки —
                    </button>
                    {allFolders.map(f => (
                      <button key={f} onClick={() => moveTo(f)} className="w-full text-left px-5 py-1.5 text-[11px] font-mono text-gray-300 hover:bg-white/[0.05] truncate nx-press">
                        {f}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            <button
              onClick={() => { handleCopyLink(ctx.material); closeCtx(); }}
              className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left text-xs font-mono text-gray-200 hover:bg-white/[0.06] nx-press"
            >
              <Link className="w-3.5 h-3.5" /> Скопировать ссылку
            </button>
            <button
              onClick={() => { openSendModal(ctx.material); closeCtx(); }}
              className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left text-xs font-mono text-gray-200 hover:bg-white/[0.06] nx-press"
            >
              <MessageCircle className="w-3.5 h-3.5" /> Поделиться в чате
            </button>
            <a
              href={shareUrls(ctx.material).telegram}
              target="_blank"
              rel="noopener noreferrer"
              onClick={closeCtx}
              className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left text-xs font-mono text-gray-200 hover:bg-white/[0.06] nx-press"
            >
              <Send className="w-3.5 h-3.5" /> В Telegram
            </a>
            <a
              href={shareUrls(ctx.material).max}
              target="_blank"
              rel="noopener noreferrer"
              onClick={closeCtx}
              className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left text-xs font-mono text-gray-200 hover:bg-white/[0.06] nx-press"
            >
              <Send className="w-3.5 h-3.5" /> В MAX
            </a>
            {canManageMaterial(ctx.material) && (
              <button
                onClick={() => { handleDelete(ctx.material.id); closeCtx(); }}
                className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left text-xs font-mono hover:bg-red-500/10 nx-press"
                style={{ color: '#ff6b6b' }}
              >
                <Trash className="w-3.5 h-3.5" /> Удалить
              </button>
            )}
          </div>
        </>
      )}

      <ConfirmModal isOpen={confirmState.isOpen} onConfirm={() => { confirmState.onConfirm(); closeConfirm(); }} onCancel={closeConfirm}
        title={confirmState.title} message={confirmState.message} type={confirmState.type} />
    </div>
  );
}
