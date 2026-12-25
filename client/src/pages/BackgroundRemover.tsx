import { useState, useRef, useCallback, useEffect } from 'react';
import {
  Upload,
  Download,
  Trash2,
  Image as ImageIcon,
  Loader2,
  Paintbrush,
  Eye,
  EyeOff,
  Zap,
  Undo2,
  Pipette,
  Copy,
  RefreshCw,
  Check,
  Eraser,
  RotateCcw,
} from 'lucide-react';
import { showToast } from '../components/ui/NexusModal';
import {
  type RemoveMode,
  type BrushMode,
  type WorkingImage,
  type MaskModel,
  type SeedColor,
  isAiModelReady,
  loadWorkingImage,
  samplePixelColor,
  runLocalU2NetP,
  runFloodFill,
  buildEffectiveAlpha,
  applyAlphaToImageData,
  drawMaskOverlay,
  createEmptyMask,
  createMaskFromAlpha,
  paintBrushStroke,
  computeRemovedPercent,
  imageDataToPngBlob,
} from '../utils/bgRemoverEngine';

type PreviewBg = 'checker' | 'white' | 'dark';

const MAX_BRUSH_HISTORY = 12;

export default function BackgroundRemover() {
  const [original, setOriginal] = useState<string | null>(null);
  const [fileName, setFileName] = useState('image');
  const [result, setResult] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState('');
  const [mode, setMode] = useState<RemoveMode>('ai');
  const [aiReady, setAiReady] = useState(() => isAiModelReady());
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);

  // Fine-tuning params
  const [tolerance, setTolerance] = useState(30);
  const [threshold, setThreshold] = useState(50);
  const [feather, setFeather] = useState(30);
  const [edgeBlur, setEdgeBlur] = useState(true);
  const [pickedColor, setPickedColor] = useState<SeedColor | null>(null);
  const [eyedropperActive, setEyedropperActive] = useState(false);

  // Brush state
  const [brushMode, setBrushMode] = useState<BrushMode>('erase');
  const [brushSize, setBrushSize] = useState(28);
  const [showMask, setShowMask] = useState(false);
  const [hasMask, setHasMask] = useState(false);
  const [canUndoBrush, setCanUndoBrush] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number; visible: boolean }>({ x: 0, y: 0, visible: false });
  const [removedPct, setRemovedPct] = useState(0);
  const [copied, setCopied] = useState(false);

  // Preview background
  const [previewBg, setPreviewBg] = useState<PreviewBg>('checker');

  const inputRef = useRef<HTMLInputElement>(null);
  const originalUrlRef = useRef<string | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const workingRef = useRef<WorkingImage | null>(null);
  const maskModelRef = useRef<MaskModel | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement>(null);
  const imgDisplayRef = useRef<HTMLImageElement>(null);
  const brushHistoryRef = useRef<Uint8Array[]>([]);
  const isPaintingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const rafPreviewRef = useRef<number | null>(null);
  const floodTimerRef = useRef<number | null>(null);

  // Revoke blob URLs cleanly on unmount
  useEffect(() => {
    return () => {
      if (originalUrlRef.current) URL.revokeObjectURL(originalUrlRef.current);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      if (rafPreviewRef.current) cancelAnimationFrame(rafPreviewRef.current);
      if (floodTimerRef.current) window.clearTimeout(floodTimerRef.current);
    };
  }, []);

  const setResultUrl = useCallback((blob: Blob) => {
    const nextUrl = URL.createObjectURL(blob);
    if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    resultUrlRef.current = nextUrl;
    setResult(nextUrl);
  }, []);

  // Recompute cutout PNG & optional red mask overlay from current maskModelRef + slider params
  const renderFromMask = useCallback(
    (opts: { threshold: number; feather: number; edgeBlur: boolean; showMask: boolean }) => {
      const working = workingRef.current;
      const mask = maskModelRef.current;
      if (!working || !mask) return;

      const effective = buildEffectiveAlpha(mask, opts.threshold, opts.feather, opts.edgeBlur ? 1 : 0);
      setRemovedPct(computeRemovedPercent(effective));

      if (maskCanvasRef.current) {
        drawMaskOverlay(maskCanvasRef.current, effective, mask.width, mask.height);
      }

      const cutoutData = applyAlphaToImageData(working.sourceData, effective);
      imageDataToPngBlob(cutoutData).then((blob) => {
        if (blob) setResultUrl(blob);
      });
    },
    [setResultUrl]
  );

  // Ensure mask overlay canvas redraws whenever showMask turns on or result img mounts
  useEffect(() => {
    if (!showMask) {
      const canvas = maskCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }
    const mask = maskModelRef.current;
    const working = workingRef.current;
    if (!mask || !working || !maskCanvasRef.current) return;
    const effective = buildEffectiveAlpha(mask, threshold, feather, edgeBlur ? 1 : 0);
    drawMaskOverlay(maskCanvasRef.current, effective, mask.width, mask.height);
  }, [showMask, hasMask, result, threshold, feather, edgeBlur]);

  const runModeOnWorking = useCallback(
    async (
      working: WorkingImage,
      targetMode: RemoveMode,
      opts?: { tolerance?: number; seedColor?: SeedColor | null }
    ) => {
      setError('');
      setProcessing(true);
      brushHistoryRef.current = [];
      setCanUndoBrush(false);

      const tol = opts?.tolerance ?? tolerance;
      const seed = opts?.seedColor !== undefined ? opts.seedColor : pickedColor;

      try {
        if (targetMode === 'ai') {
          setProgress(aiReady ? 'Анализ изображения...' : 'Подготовка нейросети...');
          const rawAlpha = await runLocalU2NetP(working, (msg) => setProgress(msg));
          setAiReady(true);
          const mask = createMaskFromAlpha(rawAlpha, working.width, working.height, 'ai');
          maskModelRef.current = mask;
          setHasMask(true);
          setProgress('');
          renderFromMask({ threshold, feather, edgeBlur, showMask });
        } else if (targetMode === 'flood') {
          setProgress('Удаление фона (Flood-fill)...');
          await new Promise((r) => setTimeout(r, 16));
          const rawAlpha = runFloodFill(working, tol, seed);
          const mask = createMaskFromAlpha(rawAlpha, working.width, working.height, 'flood');
          maskModelRef.current = mask;
          setHasMask(true);
          setProgress('');
          renderFromMask({ threshold, feather, edgeBlur, showMask });
        } else {
          const mask = createEmptyMask(working.width, working.height);
          maskModelRef.current = mask;
          setHasMask(true);
          setProgress('');
          renderFromMask({ threshold: 50, feather, edgeBlur: false, showMask });
          setShowMask(true);
        }
      } catch (err: any) {
        const msg = err?.message || 'Не удалось обработать изображение';
        setError(msg);
        setProgress('');
      } finally {
        setProcessing(false);
      }
    },
    [aiReady, tolerance, pickedColor, threshold, feather, edgeBlur, showMask, renderFromMask]
  );

  const processFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        setError('Выберите изображение (PNG, JPG, WebP)');
        return;
      }
      if (file.size > 25 * 1024 * 1024) {
        setError('Файл слишком большой (максимум 25 МБ)');
        return;
      }

      setError('');
      setResult(null);
      setHasMask(false);
      setPickedColor(null);
      setEyedropperActive(false);
      setShowMask(false);
      setRemovedPct(0);
      brushHistoryRef.current = [];
      setCanUndoBrush(false);
      maskModelRef.current = null;

      const cleanName = file.name.replace(/\.[^/.]+$/, '') || 'image';
      setFileName(cleanName);

      if (originalUrlRef.current) URL.revokeObjectURL(originalUrlRef.current);
      const origUrl = URL.createObjectURL(file);
      originalUrlRef.current = origUrl;
      setOriginal(origUrl);

      try {
        setProcessing(true);
        setProgress('Чтение изображения...');
        const working = await loadWorkingImage(file);
        workingRef.current = working;
        await runModeOnWorking(working, mode, { seedColor: null });
      } catch (err: any) {
        setError(err?.message || 'Ошибка загрузки файла');
        setProgress('');
        setProcessing(false);
      }
    },
    [mode, runModeOnWorking]
  );

  // Ctrl+V image paste support
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            e.preventDefault();
            processFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [processFile]);

  // Re-run when user switches mode AFTER loading an image
  const handleSwitchMode = (nextMode: RemoveMode) => {
    setMode(nextMode);
    setError('');
    setEyedropperActive(false);
    if (workingRef.current) {
      if (nextMode === 'brush') {
        if (!maskModelRef.current) {
          const mask = createEmptyMask(workingRef.current.width, workingRef.current.height);
          maskModelRef.current = mask;
          setHasMask(true);
        }
        setShowMask(true);
        renderFromMask({ threshold: 50, feather, edgeBlur: false, showMask: true });
      } else {
        runModeOnWorking(workingRef.current, nextMode);
      }
    }
  };

  // Live threshold / feather / edgeBlur update (instant ~5ms, no re-running neural net!)
  const handleThresholdChange = (val: number) => {
    setThreshold(val);
    if (maskModelRef.current && maskModelRef.current.modeUsed !== 'brush') {
      renderFromMask({ threshold: val, feather, edgeBlur, showMask });
    }
  };

  const handleFeatherChange = (val: number) => {
    setFeather(val);
    if (maskModelRef.current && maskModelRef.current.modeUsed !== 'brush') {
      renderFromMask({ threshold, feather: val, edgeBlur, showMask });
    }
  };

  const handleEdgeBlurToggle = () => {
    const next = !edgeBlur;
    setEdgeBlur(next);
    if (maskModelRef.current && maskModelRef.current.modeUsed !== 'brush') {
      renderFromMask({ threshold, feather, edgeBlur: next, showMask });
    }
  };

  // Debounced live Flood-fill tolerance update
  const handleToleranceChange = (val: number) => {
    setTolerance(val);
    if (floodTimerRef.current) window.clearTimeout(floodTimerRef.current);
    if (workingRef.current && mode === 'flood') {
      floodTimerRef.current = window.setTimeout(() => {
        if (!workingRef.current) return;
        const rawAlpha = runFloodFill(workingRef.current, val, pickedColor);
        const mask = createMaskFromAlpha(rawAlpha, workingRef.current.width, workingRef.current.height, 'flood');
        maskModelRef.current = mask;
        setHasMask(true);
        renderFromMask({ threshold, feather, edgeBlur, showMask });
      }, 140);
    }
  };

  // Eyedropper click on Original image
  const handleOriginalClick = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!eyedropperActive || !workingRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const u = (e.clientX - rect.left) / rect.width;
    const v = (e.clientY - rect.top) / rect.height;
    const seed = samplePixelColor(workingRef.current, u, v);
    setPickedColor(seed);
    setEyedropperActive(false);
    // Switch to flood mode automatically if user picks a color
    if (mode !== 'flood') setMode('flood');
    const rawAlpha = runFloodFill(workingRef.current, tolerance, seed);
    const mask = createMaskFromAlpha(rawAlpha, workingRef.current.width, workingRef.current.height, 'flood');
    maskModelRef.current = mask;
    setHasMask(true);
    renderFromMask({ threshold, feather, edgeBlur, showMask });
  };

  // ── Brush painting (smooth interpolated strokes + pointer capture + undo) ──
  const clientToImageCoords = useCallback((clientX: number, clientY: number) => {
    const canvas = maskCanvasRef.current;
    const working = workingRef.current;
    if (!canvas || !working) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.round(((clientX - rect.left) / rect.width) * working.width);
    const y = Math.round(((clientY - rect.top) / rect.height) * working.height);
    return { x, y, scale: working.width / rect.width };
  }, []);

  const scheduleLiveBrushRender = useCallback(() => {
    if (rafPreviewRef.current !== null) return;
    rafPreviewRef.current = requestAnimationFrame(() => {
      rafPreviewRef.current = null;
      renderFromMask({ threshold, feather, edgeBlur, showMask });
    });
  }, [threshold, feather, edgeBlur, showMask, renderFromMask]);

  const ensureMaskForBrush = useCallback((): MaskModel | null => {
    const working = workingRef.current;
    if (!working) return null;
    if (!maskModelRef.current) {
      const empty = createEmptyMask(working.width, working.height);
      maskModelRef.current = empty;
      setHasMask(true);
    }
    return maskModelRef.current;
  }, []);

  const pushBrushUndo = useCallback(() => {
    const mask = maskModelRef.current;
    if (!mask) return;
    brushHistoryRef.current.push(new Uint8Array(mask.brushOverride));
    if (brushHistoryRef.current.length > MAX_BRUSH_HISTORY) {
      brushHistoryRef.current.shift();
    }
    setCanUndoBrush(true);
  }, []);

  const paintSegment = useCallback(
    (x0: number, y0: number, x1: number, y1: number, radius: number) => {
      const mask = maskModelRef.current;
      if (!mask) return;
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dist = Math.hypot(dx, dy);
      const steps = Math.max(1, Math.ceil(dist / Math.max(1, radius * 0.35)));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = Math.round(x0 + dx * t);
        const py = Math.round(y0 + dy * t);
        paintBrushStroke(mask.brushOverride, mask.width, mask.height, px, py, radius, brushMode);
      }
    },
    [brushMode]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (processing) return;
      const mask = ensureMaskForBrush();
      if (!mask) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      pushBrushUndo();
      isPaintingRef.current = true;
      const pt = clientToImageCoords(e.clientX, e.clientY);
      if (!pt) return;
      const r = Math.max(2, Math.round((brushSize * pt.scale) / 2));
      paintBrushStroke(mask.brushOverride, mask.width, mask.height, pt.x, pt.y, r, brushMode);
      lastPtRef.current = { x: pt.x, y: pt.y };
      scheduleLiveBrushRender();
    },
    [processing, ensureMaskForBrush, pushBrushUndo, clientToImageCoords, brushSize, brushMode, scheduleLiveBrushRender]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = maskCanvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        setCursorPos({ x: e.clientX - rect.left, y: e.clientY - rect.top, visible: true });
      }
      if (!isPaintingRef.current) return;
      const pt = clientToImageCoords(e.clientX, e.clientY);
      if (!pt) return;
      const r = Math.max(2, Math.round((brushSize * pt.scale) / 2));
      const prev = lastPtRef.current || pt;
      paintSegment(prev.x, prev.y, pt.x, pt.y, r);
      lastPtRef.current = { x: pt.x, y: pt.y };
      scheduleLiveBrushRender();
    },
    [clientToImageCoords, brushSize, paintSegment, scheduleLiveBrushRender]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isPaintingRef.current) return;
      isPaintingRef.current = false;
      lastPtRef.current = null;
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      renderFromMask({ threshold, feather, edgeBlur, showMask });
    },
    [threshold, feather, edgeBlur, showMask, renderFromMask]
  );

  const handlePointerEnter = useCallback(() => {
    setCursorPos((p) => ({ ...p, visible: true }));
  }, []);

  const handlePointerLeave = useCallback(() => {
    setCursorPos((p) => ({ ...p, visible: false }));
  }, []);

  const handleUndoBrush = useCallback(() => {
    const mask = maskModelRef.current;
    const prev = brushHistoryRef.current.pop();
    if (!mask || !prev) return;
    mask.brushOverride = prev;
    setCanUndoBrush(brushHistoryRef.current.length > 0);
    renderFromMask({ threshold, feather, edgeBlur, showMask });
  }, [threshold, feather, edgeBlur, showMask, renderFromMask]);

  const handleResetBrush = useCallback(() => {
    const mask = maskModelRef.current;
    if (!mask) return;
    brushHistoryRef.current = [];
    setCanUndoBrush(false);
    mask.brushOverride = new Uint8Array(mask.width * mask.height);
    renderFromMask({ threshold, feather, edgeBlur, showMask });
    showToast('Правки кистью сброшены', 'info');
  }, [threshold, feather, edgeBlur, showMask, renderFromMask]);

  // Hotkeys: E (erase), R (restore), M (toggle mask), Ctrl+Z / Cmd+Z (undo brush)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!hasMask) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'z' && brushHistoryRef.current.length > 0) {
        e.preventDefault();
        handleUndoBrush();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (key === 'e' || key === 'у') setBrushMode('erase');
      else if (key === 'r' || key === 'к') setBrushMode('restore');
      else if (key === 'm' || key === 'ь') setShowMask((v) => !v);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasMask, handleUndoBrush]);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const f = e.dataTransfer.files?.[0];
      if (f) processFile(f);
    },
    [processFile]
  );

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0];
      if (f) processFile(f);
      e.target.value = '';
    },
    [processFile]
  );

  const handleDownload = useCallback(() => {
    if (!result) return;
    const a = document.createElement('a');
    a.href = result;
    a.download = `${fileName}-no-bg.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [result, fileName]);

  const handleCopyPng = useCallback(async () => {
    if (!result) return;
    try {
      const res = await fetch(result);
      const blob = await res.blob();
      if (navigator.clipboard && 'ClipboardItem' in window) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopied(true);
        showToast('Изображение скопировано в буфер', 'success');
        window.setTimeout(() => setCopied(false), 1600);
      } else {
        showToast('Браузер не поддерживает копирование PNG — скачайте файл', 'info');
      }
    } catch {
      showToast('Не удалось скопировать в буфер', 'error');
    }
  }, [result]);

  const handleClear = useCallback(() => {
    if (originalUrlRef.current) {
      URL.revokeObjectURL(originalUrlRef.current);
      originalUrlRef.current = null;
    }
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setOriginal(null);
    setResult(null);
    setError('');
    setHasMask(false);
    setPickedColor(null);
    setEyedropperActive(false);
    setShowMask(false);
    setRemovedPct(0);
    workingRef.current = null;
    maskModelRef.current = null;
    brushHistoryRef.current = [];
    setCanUndoBrush(false);
  }, []);

  const bgPreviewStyle: React.CSSProperties =
    previewBg === 'white'
      ? { background: '#ffffff' }
      : previewBg === 'dark'
        ? { background: '#181820' }
        : {};

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-bold font-mono tracking-tight"
            style={{ color: 'var(--color-text-primary)' }}
          >
            УДАЛЕНИЕ ФОНА
          </h1>
          <p className="text-xs sm:text-sm font-mono mt-1" style={{ color: 'var(--color-text-secondary)' }}>
            Локальная нейросеть U2Net-P (4.4 МБ) + Flood-fill с пипеткой + точная кисть
          </p>
        </div>

        {original && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="cp-mini-btn flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-mono nx-press"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Другое фото
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-mono text-red-500 border border-red-500/25 hover:bg-red-500/10 transition-colors nx-press"
            >
              <Trash2 className="w-3.5 h-3.5" /> Очистить
            </button>
          </div>
        )}
      </div>

      {/* Mode selector — ALWAYS visible (before and after upload!) */}
      <div className="cp-toolbar rounded-2xl border p-3 flex flex-wrap items-center gap-2.5">
        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider mr-1" style={{ color: 'var(--color-text-tertiary)' }}>
          РЕЖИМ
        </span>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl cp-segmented">
          <button
            type="button"
            onClick={() => handleSwitchMode('ai')}
            disabled={processing}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-mono font-semibold transition-colors nx-press ${
              mode === 'ai' ? 'is-active' : ''
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Нейросеть</span>
            {aiReady && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Модель загружена в память" />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSwitchMode('flood')}
            disabled={processing}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-mono font-semibold transition-colors nx-press ${
              mode === 'flood' ? 'is-active' : ''
            }`}
          >
            <Pipette className="w-3.5 h-3.5" />
            <span>Flood-fill</span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchMode('brush')}
            disabled={processing}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-xs font-mono font-semibold transition-colors nx-press ${
              mode === 'brush' ? 'is-active' : ''
            }`}
          >
            <Paintbrush className="w-3.5 h-3.5" />
            <span>Кисть</span>
          </button>
        </div>

        <span className="text-xs font-mono ml-auto" style={{ color: 'var(--color-text-tertiary)' }}>
          {mode === 'ai' && 'Локально в браузере · U2Net-P 4.4 МБ · люди, животные, предметы'}
          {mode === 'flood' && 'Мгновенно · однотонный и градиентный фон + пипетка цвета'}
          {mode === 'brush' && 'Ручное вырезание кистью — без автообработки'}
        </span>
      </div>

      {/* Dropzone when no image */}
      {!original && (
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className="rounded-2xl border-2 border-dashed p-10 sm:p-14 flex flex-col items-center justify-center cursor-pointer transition-colors"
          style={{
            borderColor: dragOver ? 'var(--color-primary)' : 'color-mix(in srgb, var(--color-border) 65%, transparent)',
            background: dragOver
              ? 'color-mix(in srgb, var(--color-primary) 8%, transparent)'
              : 'color-mix(in srgb, var(--color-card) 50%, transparent)',
          }}
        >
          <Upload className="w-11 h-11 mb-3" style={{ color: dragOver ? 'var(--color-primary)' : 'var(--color-text-tertiary)' }} />
          <p className="text-sm font-mono font-semibold mb-1" style={{ color: 'var(--color-text-primary)' }}>
            Перетащите фото сюда, нажмите для выбора или вставьте Ctrl+V
          </p>
          <p className="text-xs font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
            PNG, JPG, WebP · до 25 МБ · обработка полностью на вашем устройстве
          </p>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Error banner */}
      {error && (
        <div
          className="p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--color-danger) 10%, transparent)',
            borderColor: 'color-mix(in srgb, var(--color-danger) 32%, transparent)',
          }}
        >
          <p className="text-xs sm:text-sm font-mono" style={{ color: 'var(--color-danger)' }}>
            {error}
          </p>
          {original && mode !== 'flood' && (
            <button
              type="button"
              onClick={() => handleSwitchMode('flood')}
              className="cp-mini-btn px-3 py-1.5 rounded-lg text-xs font-mono font-semibold"
            >
              Переключиться в Flood-fill
            </button>
          )}
        </div>
      )}

      {/* Controls when image is loaded */}
      {original && (
        <div className="space-y-2.5">
          {/* Mode-specific parameter controls */}
          {(mode === 'ai' || mode === 'flood') && (
            <div className="cp-toolbar rounded-2xl border p-3.5 flex flex-wrap items-center gap-x-5 gap-y-3">
              {mode === 'flood' && (
                <>
                  <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                    <span className="text-[11px] font-mono font-semibold flex-shrink-0" style={{ color: 'var(--color-text-secondary)' }}>
                      ДОПУСК
                    </span>
                    <input
                      type="range"
                      min={5}
                      max={100}
                      value={tolerance}
                      onChange={(e) => handleToleranceChange(Number(e.target.value))}
                      className="flex-1 accent-[var(--color-primary)]"
                    />
                    <span className="text-xs font-mono w-7 text-right" style={{ color: 'var(--color-primary)' }}>
                      {tolerance}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEyedropperActive((v) => !v)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono border transition-colors nx-press ${
                        eyedropperActive ? 'cp-on-accent' : 'cp-mini-btn'
                      }`}
                      style={
                        eyedropperActive
                          ? { backgroundColor: 'var(--color-primary)', borderColor: 'var(--color-primary)' }
                          : undefined
                      }
                    >
                      <Pipette className="w-3.5 h-3.5" />
                      {eyedropperActive ? 'Кликните по фону слева' : 'Цвет фона (пипетка)'}
                    </button>

                    {pickedColor && (
                      <button
                        type="button"
                        onClick={() => {
                          setPickedColor(null);
                          if (workingRef.current) runModeOnWorking(workingRef.current, 'flood', { seedColor: null });
                        }}
                        className="cp-mini-btn flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-mono"
                        title="Сбросить выбранный цвет"
                      >
                        <span
                          className="w-3.5 h-3.5 rounded border border-white/30"
                          style={{ backgroundColor: `rgb(${pickedColor.r},${pickedColor.g},${pickedColor.b})` }}
                        />
                        <span>Сбросить</span>
                      </button>
                    )}
                  </div>
                </>
              )}

              {mode === 'ai' && (
                <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                  <span className="text-[11px] font-mono font-semibold flex-shrink-0" style={{ color: 'var(--color-text-secondary)' }}>
                    ПОРОГ ВЫРЕЗАНИЯ
                  </span>
                  <input
                    type="range"
                    min={15}
                    max={85}
                    value={threshold}
                    onChange={(e) => handleThresholdChange(Number(e.target.value))}
                    className="flex-1 accent-[var(--color-primary)]"
                  />
                  <span className="text-xs font-mono w-8 text-right" style={{ color: 'var(--color-primary)' }}>
                    {threshold}%
                  </span>
                </div>
              )}

              <div className="flex items-center gap-2.5 min-w-[180px]">
                <span className="text-[11px] font-mono font-semibold flex-shrink-0" style={{ color: 'var(--color-text-secondary)' }}>
                  КРАЯ
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={feather}
                  onChange={(e) => handleFeatherChange(Number(e.target.value))}
                  className="w-24 accent-[var(--color-primary)]"
                />
                <span className="text-xs font-mono w-8 text-right" style={{ color: 'var(--color-primary)' }}>
                  {feather}%
                </span>
              </div>

              <label className="flex items-center gap-1.5 text-xs font-mono cursor-pointer select-none" style={{ color: 'var(--color-text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={edgeBlur}
                  onChange={handleEdgeBlurToggle}
                  className="accent-[var(--color-primary)]"
                />
                Сгладить контур
              </label>
            </div>
          )}

          {/* Brush toolbar — available whenever mask exists (or in brush mode) */}
          {(hasMask || mode === 'brush') && (
            <div className="cp-toolbar rounded-2xl border p-3 flex flex-wrap items-center gap-2">
              <Paintbrush className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--color-text-tertiary)' }} />
              <span className="text-[11px] font-mono font-semibold mr-1" style={{ color: 'var(--color-text-secondary)' }}>
                КИСТЬ
              </span>

              <button
                type="button"
                onClick={() => setBrushMode('erase')}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono border transition-colors nx-press"
                style={
                  brushMode === 'erase'
                    ? {
                        backgroundColor: 'color-mix(in srgb, var(--color-danger) 18%, transparent)',
                        color: 'var(--color-danger)',
                        borderColor: 'color-mix(in srgb, var(--color-danger) 42%, transparent)',
                      }
                    : {
                        color: 'var(--color-text-secondary)',
                        borderColor: 'transparent',
                      }
                }
                title="Стереть область (E)"
              >
                <Eraser className="w-3.5 h-3.5" /> Стереть (E)
              </button>

              <button
                type="button"
                onClick={() => setBrushMode('restore')}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono border transition-colors nx-press"
                style={
                  brushMode === 'restore'
                    ? {
                        backgroundColor: 'rgba(22, 163, 74, 0.18)',
                        color: '#16a34a',
                        borderColor: 'rgba(22, 163, 74, 0.42)',
                      }
                    : {
                        color: 'var(--color-text-secondary)',
                        borderColor: 'transparent',
                      }
                }
                title="Восстановить область (R)"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Вернуть (R)
              </button>

              <div className="flex items-center gap-2 ml-1">
                <span className="text-[11px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                  Размер
                </span>
                <input
                  type="range"
                  min={6}
                  max={120}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  className="w-24 accent-[var(--color-primary)]"
                />
                <span className="text-xs font-mono w-7 text-right" style={{ color: 'var(--color-primary)' }}>
                  {brushSize}
                </span>
              </div>

              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={handleUndoBrush}
                  disabled={!canUndoBrush}
                  className="cp-mini-btn flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-mono disabled:opacity-40"
                  title="Отменить мазок (Ctrl+Z)"
                >
                  <Undo2 className="w-3.5 h-3.5" /> Отменить
                </button>
                <button
                  type="button"
                  onClick={handleResetBrush}
                  disabled={!hasMask}
                  className="cp-mini-btn px-2.5 py-1.5 rounded-lg text-xs font-mono disabled:opacity-40"
                  title="Сбросить все правки кистью"
                >
                  Сброс
                </button>
                <button
                  type="button"
                  onClick={() => setShowMask((v) => !v)}
                  className="cp-mini-btn flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono"
                  style={
                    showMask
                      ? {
                          color: 'var(--color-danger)',
                          borderColor: 'color-mix(in srgb, var(--color-danger) 38%, transparent)',
                        }
                      : undefined
                  }
                  title="Показать маску удаления (M)"
                >
                  {showMask ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  Маска (M)
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Side-by-side preview */}
      {original && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-5">
          {/* Original */}
          <div className="nx-panel rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b cp-subborder flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4" style={{ color: 'var(--color-text-tertiary)' }} />
                <span className="text-xs font-mono font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                  ОРИГИНАЛ
                </span>
                {workingRef.current && (
                  <span className="text-[10px] font-mono" style={{ color: 'var(--color-text-tertiary)' }}>
                    {workingRef.current.width}×{workingRef.current.height}
                  </span>
                )}
              </div>
              {eyedropperActive && (
                <span className="text-[10px] font-mono font-semibold" style={{ color: 'var(--color-primary)' }}>
                  Кликните по цвету фона
                </span>
              )}
            </div>
            <div className="p-4 flex items-center justify-center min-h-[300px] sm:min-h-[380px] overflow-hidden">
              <img
                loading="lazy"
                decoding="async"
                src={original}
                alt="Оригинал"
                onClick={handleOriginalClick}
                className={`max-w-full max-h-[440px] rounded-xl object-contain select-none ${
                  eyedropperActive ? 'cursor-crosshair ring-2 ring-[var(--color-primary)]' : ''
                }`}
              />
            </div>
          </div>

          {/* Result */}
          <div className="nx-panel rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b cp-subborder flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4" style={{ color: 'var(--color-primary)' }} />
                <span className="text-xs font-mono font-semibold" style={{ color: 'var(--color-primary)' }}>
                  РЕЗУЛЬТАТ
                </span>
                {result && !processing && (
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded cp-mini-btn">
                    удалено ~{removedPct}%
                  </span>
                )}
              </div>

              {result && !processing && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {/* Preview background switcher */}
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg cp-segmented mr-1">
                    <button
                      type="button"
                      onClick={() => setPreviewBg('checker')}
                      className={`px-2 py-1 rounded-md text-[10px] font-mono ${previewBg === 'checker' ? 'is-active' : ''}`}
                      title="Прозрачный фон (шахматка)"
                    >
                      Шахм.
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewBg('white')}
                      className={`px-2 py-1 rounded-md text-[10px] font-mono ${previewBg === 'white' ? 'is-active' : ''}`}
                      title="На белом фоне"
                    >
                      Бел.
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewBg('dark')}
                      className={`px-2 py-1 rounded-md text-[10px] font-mono ${previewBg === 'dark' ? 'is-active' : ''}`}
                      title="На тёмном фоне"
                    >
                      Тёмн.
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyPng}
                    className="cp-mini-btn flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-mono nx-press"
                    title="Скопировать PNG в буфер"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownload}
                    className="btn-primary flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold nx-press"
                  >
                    <Download className="w-3.5 h-3.5" /> PNG
                  </button>
                </div>
              )}
            </div>

            <div
              className={`p-4 flex items-center justify-center min-h-[300px] sm:min-h-[380px] overflow-hidden ${
                previewBg === 'checker' ? 'bg-remover-checker' : ''
              }`}
              style={bgPreviewStyle}
            >
              {processing ? (
                <div className="flex flex-col items-center gap-3 text-center px-4">
                  <Loader2 className="w-9 h-9 animate-spin" style={{ color: 'var(--color-primary)' }} />
                  <p className="text-sm font-mono" style={{ color: 'var(--color-text-secondary)' }}>
                    {progress || 'Обработка...'}
                  </p>
                </div>
              ) : result ? (
                <div className="relative inline-block max-w-full">
                  <img
                    ref={imgDisplayRef}
                    loading="lazy"
                    decoding="async"
                    src={result}
                    alt="Результат"
                    draggable={false}
                    className="block max-w-full max-h-[440px] rounded-xl object-contain select-none"
                  />
                  {hasMask && (
                    <>
                      <canvas
                        ref={maskCanvasRef}
                        onPointerDown={handlePointerDown}
                        onPointerMove={handlePointerMove}
                        onPointerUp={handlePointerUp}
                        onPointerCancel={handlePointerUp}
                        onPointerEnter={handlePointerEnter}
                        onPointerLeave={handlePointerLeave}
                        className="absolute inset-0 w-full h-full rounded-xl touch-none cursor-crosshair"
                      />
                      {/* Live brush cursor circle */}
                      {cursorPos.visible && (
                        <div
                          className="pointer-events-none absolute rounded-full border-2"
                          style={{
                            width: brushSize,
                            height: brushSize,
                            left: cursorPos.x - brushSize / 2,
                            top: cursorPos.y - brushSize / 2,
                            borderColor: brushMode === 'erase' ? '#ef4444' : '#22c55e',
                            backgroundColor: brushMode === 'erase' ? 'rgba(239,68,68,0.15)' : 'rgba(34,197,94,0.15)',
                          }}
                        />
                      )}
                    </>
                  )}
                </div>
              ) : (
                <p className="text-sm font-mono text-center" style={{ color: 'var(--color-text-tertiary)' }}>
                  {error ? 'Выберите режим выше или загрузите другое фото' : 'Результат появится здесь'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
