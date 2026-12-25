import type { InferenceSession, Tensor } from 'onnxruntime-web/wasm';

export type RemoveMode = 'ai' | 'flood' | 'brush';
export type BrushMode = 'erase' | 'restore';

export const MODEL_URL = '/models/u2netp.onnx';
export const WASM_PATH = '/ort/';
const MAX_WORKING_SIDE = 1920;
const U2NET_SIZE = 320;
const IMAGENET_MEAN = [0.485, 0.456, 0.406];
const IMAGENET_STD = [0.229, 0.224, 0.225];

export interface WorkingImage {
  width: number;
  height: number;
  origWidth: number;
  origHeight: number;
  scale: number;
  sourceData: ImageData;
}

export interface MaskModel {
  /** Raw foreground probability 0..255 (255 = keep object, 0 = background) */
  rawAlpha: Uint8Array;
  /** Brush overrides: 0 = auto, 1 = force erase, 2 = force restore */
  brushOverride: Uint8Array;
  width: number;
  height: number;
  modeUsed: RemoveMode;
}

export interface SeedColor {
  r: number;
  g: number;
  b: number;
  x?: number;
  y?: number;
}

// ── Singleton ONNX session (loaded once per browser tab) ──
let cachedSession: InferenceSession | null = null;
let sessionPromise: Promise<InferenceSession> | null = null;

export function isAiModelReady(): boolean {
  return cachedSession !== null;
}

export async function clearAiModelCache(): Promise<void> {
  if (cachedSession) {
    try {
      await cachedSession.release();
    } catch { /* ignore */ }
    cachedSession = null;
  }
  sessionPromise = null;
}

async function getU2NetPSession(onProgress?: (msg: string) => void): Promise<InferenceSession> {
  if (cachedSession) return cachedSession;
  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    onProgress?.('Загрузка WASM-движка...');
    const ort = await import('onnxruntime-web/wasm');
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = WASM_PATH;

    onProgress?.('Загрузка нейросети U2Net-P (4.4 МБ)...');
    const res = await fetch(MODEL_URL, { cache: 'force-cache' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || ct.includes('text/html')) {
      throw new Error(
        `Не удалось загрузить модель ${MODEL_URL} (HTTP ${res.status}). Переключитесь в режим Flood-fill.`
      );
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 100_000) {
      throw new Error('Файл модели повреждён или не найден. Попробуйте режим Flood-fill.');
    }

    onProgress?.('Инициализация нейросети...');
    const session = await ort.InferenceSession.create(new Uint8Array(buf), {
      executionProviders: ['wasm'],
    });
    cachedSession = session;
    return session;
  })().catch((err) => {
    sessionPromise = null;
    throw err;
  });

  return sessionPromise;
}

export function imageDataToCanvas(imgData: ImageData): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = imgData.width;
  c.height = imgData.height;
  c.getContext('2d', { willReadFrequently: true })!.putImageData(imgData, 0, 0);
  return c;
}

/** Decode image File into bounded working ImageData (prevents OOM on 24MP phone photos). */
export async function loadWorkingImage(file: File): Promise<WorkingImage> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Не удалось открыть изображение — попробуйте PNG, JPG или WebP'));
      el.src = url;
    });

    const origWidth = img.naturalWidth || img.width;
    const origHeight = img.naturalHeight || img.height;
    if (!origWidth || !origHeight) {
      throw new Error('Изображение имеет нулевой размер');
    }

    const maxSide = Math.max(origWidth, origHeight);
    const scale = maxSide > MAX_WORKING_SIDE ? MAX_WORKING_SIDE / maxSide : 1;
    const width = Math.max(1, Math.round(origWidth * scale));
    const height = Math.max(1, Math.round(origHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    const sourceData = ctx.getImageData(0, 0, width, height);

    return { width, height, origWidth, origHeight, scale, sourceData };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Sample pixel RGB at normalized (u, v) in [0..1] for eyedropper color picker. */
export function samplePixelColor(source: WorkingImage, u: number, v: number): SeedColor {
  const x = Math.max(0, Math.min(source.width - 1, Math.round(u * (source.width - 1))));
  const y = Math.max(0, Math.min(source.height - 1, Math.round(v * (source.height - 1))));
  const i = (y * source.width + x) * 4;
  return {
    r: source.sourceData.data[i],
    g: source.sourceData.data[i + 1],
    b: source.sourceData.data[i + 2],
    x,
    y,
  };
}

/**
 * Local U2Net-P inference (4.36 MB quantized ONNX, 320x320, ImageNet normalized).
 * Returns raw foreground alpha matte 0..255 (255 = keep object, 0 = remove background).
 */
export async function runLocalU2NetP(
  source: WorkingImage,
  onProgress?: (msg: string) => void
): Promise<Uint8Array> {
  const ort = await import('onnxruntime-web/wasm');
  const session = await getU2NetPSession(onProgress);

  onProgress?.('Анализ изображения нейросетью...');

  // Preprocess: 320x320, ImageNet mean/std, RGB CHW
  const N = U2NET_SIZE;
  const preCanvas = document.createElement('canvas');
  preCanvas.width = N;
  preCanvas.height = N;
  const preCtx = preCanvas.getContext('2d', { willReadFrequently: true })!;
  preCtx.imageSmoothingEnabled = true;
  preCtx.imageSmoothingQuality = 'high';
  preCtx.drawImage(
    imageDataToCanvas(source.sourceData),
    0, 0, source.width, source.height,
    0, 0, N, N
  );
  const rgba = preCtx.getImageData(0, 0, N, N).data;
  const input = new Float32Array(3 * N * N);
  const plane = N * N;
  const m0 = IMAGENET_MEAN[0], m1 = IMAGENET_MEAN[1], m2 = IMAGENET_MEAN[2];
  const s0 = IMAGENET_STD[0], s1 = IMAGENET_STD[1], s2 = IMAGENET_STD[2];

  for (let i = 0; i < plane; i++) {
    const p = i * 4;
    input[i] = (rgba[p] / 255 - m0) / s0;
    input[plane + i] = (rgba[p + 1] / 255 - m1) / s1;
    input[2 * plane + i] = (rgba[p + 2] / 255 - m2) / s2;
  }

  const tensor: Tensor = new ort.Tensor('float32', input, [1, 3, N, N]);
  const feeds: Record<string, Tensor> = {};
  feeds[session.inputNames[0]] = tensor;
  const results = await session.run(feeds);

  const outTensor = results[session.outputNames[0]];
  const rawOut = outTensor.data as Float32Array;

  // Safety check if model ever outputs raw logits instead of sigmoid [0..1]
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < plane; i++) {
    const v = rawOut[i];
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const needsSigmoid = minV < -0.01 || maxV > 1.01;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = N;
  maskCanvas.height = N;
  const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
  const maskImg = maskCtx.createImageData(N, N);
  for (let i = 0; i < plane; i++) {
    let v = rawOut[i];
    if (needsSigmoid) v = 1 / (1 + Math.exp(-v));
    const byte = Math.max(0, Math.min(255, Math.round(v * 255)));
    const p = i * 4;
    maskImg.data[p] = byte;
    maskImg.data[p + 1] = byte;
    maskImg.data[p + 2] = byte;
    maskImg.data[p + 3] = 255;
  }
  maskCtx.putImageData(maskImg, 0, 0);

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = source.width;
  fullCanvas.height = source.height;
  const fullCtx = fullCanvas.getContext('2d', { willReadFrequently: true })!;
  fullCtx.imageSmoothingEnabled = true;
  fullCtx.imageSmoothingQuality = 'high';
  fullCtx.drawImage(maskCanvas, 0, 0, source.width, source.height);
  const scaled = fullCtx.getImageData(0, 0, source.width, source.height).data;

  const alpha = new Uint8Array(source.width * source.height);
  for (let i = 0; i < alpha.length; i++) {
    alpha[i] = scaled[i * 4];
  }
  return alpha;
}

/**
 * Fast, smart Flood-fill background removal (typed-array BFS, per-border-seed colors,
 * alpha-aware, optional eyedropper seed color, soft anti-aliased edges).
 * Returns raw foreground alpha 0..255 (255 = keep object, 0 = remove background).
 */
export function runFloodFill(
  source: WorkingImage,
  tolerance: number,
  seedColor?: SeedColor | null
): Uint8Array {
  const { width, height, sourceData } = source;
  const data = sourceData.data;
  const total = width * height;

  const maxDist = Math.max(8, Math.min(210, tolerance * 1.65));
  const softLow = maxDist * 0.72;
  const softHigh = maxDist * 1.15;

  const visited = new Uint8Array(total);
  const rawAlpha = new Uint8Array(total);
  rawAlpha.fill(255);

  // Typed-array BFS queue (no JS dynamic array resizing / GC spikes)
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  const distTo = (idx: number, r: number, g: number, b: number): number => {
    const p = idx * 4;
    const dr = data[p] - r;
    const dg = data[p + 1] - g;
    const db = data[p + 2] - b;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  const pixelDist = (a: number, b: number): number => {
    const pa = a * 4;
    const pb = b * 4;
    const dr = data[pa] - data[pb];
    const dg = data[pa + 1] - data[pb + 1];
    const db = data[pa + 2] - data[pb + 2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  const pushSeed = (idx: number) => {
    if (idx < 0 || idx >= total || visited[idx]) return;
    visited[idx] = 1;
    const p = idx * 4;
    if (data[p + 3] < 16) {
      rawAlpha[idx] = 0;
      queue[qTail++] = idx;
      return;
    }
    if (seedColor) {
      const d = distTo(idx, seedColor.r, seedColor.g, seedColor.b);
      if (d <= maxDist) {
        rawAlpha[idx] = d <= softLow ? 0 : Math.round(((d - softLow) / Math.max(1, softHigh - softLow)) * 255);
        queue[qTail++] = idx;
      }
    } else {
      rawAlpha[idx] = 0;
      queue[qTail++] = idx;
    }
  };

  if (seedColor && seedColor.x !== undefined && seedColor.y !== undefined) {
    pushSeed(seedColor.y * width + seedColor.x);
  }

  const stepX = Math.max(1, Math.floor(width / 160));
  const stepY = Math.max(1, Math.floor(height / 160));
  for (let x = 0; x < width; x += stepX) {
    pushSeed(x);
    pushSeed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += stepY) {
    pushSeed(y * width);
    pushSeed(y * width + width - 1);
  }
  if (!seedColor) {
    pushSeed(0);
    pushSeed(width - 1);
    pushSeed((height - 1) * width);
    pushSeed(height * width - 1);
  }

  while (qHead < qTail) {
    const idx = queue[qHead++];
    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) visitNeighbor(idx - 1, idx);
    if (x < width - 1) visitNeighbor(idx + 1, idx);
    if (y > 0) visitNeighbor(idx - width, idx);
    if (y < height - 1) visitNeighbor(idx + width, idx);

    function visitNeighbor(ni: number, fromIdx: number) {
      if (visited[ni]) return;
      const np = ni * 4;
      if (data[np + 3] < 16) {
        visited[ni] = 1;
        rawAlpha[ni] = 0;
        queue[qTail++] = ni;
        return;
      }

      const fp = fromIdx * 4;
      const dSeed = seedColor
        ? distTo(ni, seedColor.r, seedColor.g, seedColor.b)
        : distTo(ni, data[fp], data[fp + 1], data[fp + 2]);
      const dNeighbor = pixelDist(ni, fromIdx);
      const effDist = seedColor
        ? dSeed
        : Math.max(dNeighbor * 1.35, Math.min(dNeighbor, maxDist * 0.85) + dSeed * 0.15);

      if (effDist <= softHigh) {
        visited[ni] = 1;
        if (effDist <= softLow) {
          rawAlpha[ni] = 0;
        } else {
          rawAlpha[ni] = Math.round(((effDist - softLow) / Math.max(1, softHigh - softLow)) * 255);
        }
        if (rawAlpha[ni] < 220) {
          queue[qTail++] = ni;
        }
      }
    }
  }

  return rawAlpha;
}

/** Separable 2D box blur on alpha channel (width x height). */
export function blurAlpha2D(src: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const r = Math.max(1, Math.min(4, Math.round(radius)));
  const tmp = new Uint8Array(src.length);
  const out = new Uint8Array(src.length);
  const span = 2 * r + 1;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const xx = Math.max(0, Math.min(width - 1, k));
      sum += src[row + xx];
    }
    for (let x = 0; x < width; x++) {
      tmp[row + x] = sum / span;
      const xOut = Math.max(0, x - r);
      const xIn = Math.min(width - 1, x + r + 1);
      sum += src[row + xIn] - src[row + xOut];
    }
  }

  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      const yy = Math.max(0, Math.min(height - 1, k));
      sum += tmp[yy * width + x];
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / span;
      const yOut = Math.max(0, y - r);
      const yIn = Math.min(height - 1, y + r + 1);
      sum += tmp[yIn * width + x] - tmp[yOut * width + x];
    }
  }
  return out;
}

/**
 * Compute effective alpha (0..255, 255 = keep, 0 = remove) from MaskModel + threshold + feather + blur.
 */
export function buildEffectiveAlpha(
  mask: MaskModel,
  threshold: number, // 10..90, default 50 (lower = remove more background, higher = keep more object)
  feather: number,   // 0..100, default 30 (soft edge width)
  edgeBlurPx: number // 0..3, default 1 (subtle 2D blur on alpha edges)
): Uint8Array {
  const total = mask.rawAlpha.length;
  const alpha = new Uint8Array(total);
  const t = Math.max(0.05, Math.min(0.95, threshold / 100));
  const halfBand = Math.max(0.008, (feather / 100) * 0.42);

  for (let i = 0; i < total; i++) {
    const ov = mask.brushOverride[i];
    if (ov === 1) {
      alpha[i] = 0;
      continue;
    }
    if (ov === 2) {
      alpha[i] = 255;
      continue;
    }
    const raw = mask.rawAlpha[i] / 255;
    if (raw <= t - halfBand) {
      alpha[i] = 0;
    } else if (raw >= t + halfBand) {
      alpha[i] = 255;
    } else {
      const norm = (raw - (t - halfBand)) / (2 * halfBand);
      const s = norm * norm * (3 - 2 * norm);
      alpha[i] = Math.round(s * 255);
    }
  }

  if (edgeBlurPx > 0) {
    const blurred = blurAlpha2D(alpha, mask.width, mask.height, edgeBlurPx);
    for (let i = 0; i < total; i++) {
      if (mask.brushOverride[i] === 0) alpha[i] = blurred[i];
    }
  }

  return alpha;
}

/** Apply effective alpha (255 = keep, 0 = transparent) onto source ImageData. */
export function applyAlphaToImageData(source: ImageData, effectiveAlpha: Uint8Array): ImageData {
  const out = new Uint8ClampedArray(source.data);
  for (let i = 0; i < effectiveAlpha.length; i++) {
    const origA = out[i * 4 + 3];
    out[i * 4 + 3] = Math.round((origA * effectiveAlpha[i]) / 255);
  }
  return new ImageData(out, source.width, source.height);
}

/** Paint semi-transparent red mask overlay showing erased areas. */
export function drawMaskOverlay(canvas: HTMLCanvasElement, effectiveAlpha: Uint8Array, width: number, height: number): void {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(width, height);
  const d = imgData.data;
  for (let i = 0; i < effectiveAlpha.length; i++) {
    const erased = 255 - effectiveAlpha[i];
    if (erased > 8) {
      const p = i * 4;
      d[p] = 239;
      d[p + 1] = 68;
      d[p + 2] = 68;
      d[p + 3] = Math.round((erased / 255) * 145);
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

/** Create empty mask model (all foreground kept — for pure manual brush mode). */
export function createEmptyMask(width: number, height: number): MaskModel {
  const rawAlpha = new Uint8Array(width * height);
  rawAlpha.fill(255);
  return {
    rawAlpha,
    brushOverride: new Uint8Array(width * height),
    width,
    height,
    modeUsed: 'brush',
  };
}

/** Create mask model from raw foreground alpha (0..255). */
export function createMaskFromAlpha(rawAlpha: Uint8Array, width: number, height: number, modeUsed: RemoveMode): MaskModel {
  return {
    rawAlpha,
    brushOverride: new Uint8Array(width * height),
    width,
    height,
    modeUsed,
  };
}

/** Paint circular brush stroke onto brushOverride array (mutates override in place for low-latency dragging). */
export function paintBrushStroke(
  brushOverride: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  mode: BrushMode
): void {
  const r = Math.max(1, Math.round(radius));
  const r2 = r * r;
  const val = mode === 'erase' ? 1 : 2;
  const minX = Math.max(0, cx - r);
  const maxX = Math.min(width - 1, cx + r);
  const minY = Math.max(0, cy - r);
  const maxY = Math.min(height - 1, cy + r);

  for (let y = minY; y <= maxY; y++) {
    const dy = y - cy;
    const dy2 = dy * dy;
    const row = y * width;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      if (dx * dx + dy2 <= r2) {
        brushOverride[row + x] = val;
      }
    }
  }
}

/** Share of transparent pixels in [0..100] for subtle status info. */
export function computeRemovedPercent(effectiveAlpha: Uint8Array): number {
  if (!effectiveAlpha.length) return 0;
  let removed = 0;
  for (let i = 0; i < effectiveAlpha.length; i++) {
    if (effectiveAlpha[i] < 128) removed++;
  }
  return Math.round((removed / effectiveAlpha.length) * 100);
}

/** Cutout ImageData -> PNG Blob (async, non-blocking). */
export function imageDataToPngBlob(imgData: ImageData): Promise<Blob | null> {
  const c = imageDataToCanvas(imgData);
  return new Promise((resolve) => c.toBlob((b) => resolve(b), 'image/png'));
}
