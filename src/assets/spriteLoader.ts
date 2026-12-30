import { ALL_CATS } from '../data/cats';

export interface LoadedSprite {
  id: string;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  // Tight visible bounding box so characters sit nicely on their drop shadow
  bounds: { x: number; y: number; w: number; h: number };
  wasFloodFilled: boolean;
}

const spriteMap = new Map<string, LoadedSprite>();

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

/**
 * Check if all 4 corners are already transparent (alpha === 0).
 * If so, keep the PNG untouched so white cats never lose interior white pixels!
 * Only opaque-background images (like chef.jpg) run border-connected BFS flood fill.
 */
function processCharacterImage(id: string, img: HTMLImageElement): LoadedSprite {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { id, canvas, width: w, height: h, bounds: { x: 0, y: 0, w, h }, wasFloodFilled: false };
  }

  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const alphaAt = (x: number, y: number) => data[(y * w + x) * 4 + 3];
  const cornersTransparent =
    alphaAt(0, 0) === 0 &&
    alphaAt(w - 1, 0) === 0 &&
    alphaAt(0, h - 1) === 0 &&
    alphaAt(w - 1, h - 1) === 0;

  let wasFloodFilled = false;

  if (!cornersTransparent) {
    wasFloodFilled = true;
    const total = w * h;
    const visited = new Uint8Array(total);
    const removed = new Uint8Array(total);
    const queue = new Int32Array(total);
    let qHead = 0;
    let qTail = 0;

    // A pixel counts as connected white background if bright and low-saturation
    const isWhiteBg = (idx: number): boolean => {
      const o = idx * 4;
      const a = data[o + 3];
      if (a === 0) return true;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const max = r > g ? (r > b ? r : b) : g > b ? g : b;
      const min = r < g ? (r < b ? r : b) : g < b ? g : b;
      return r >= 224 && g >= 224 && b >= 224 && max - min <= 26;
    };

    const tryEnqueue = (idx: number) => {
      if (!visited[idx] && isWhiteBg(idx)) {
        visited[idx] = 1;
        queue[qTail++] = idx;
      }
    };

    // Seed strictly from outer perimeter (all 4 borders)
    for (let x = 0; x < w; x++) {
      tryEnqueue(x);
      tryEnqueue((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      tryEnqueue(y * w);
      tryEnqueue(y * w + (w - 1));
    }

    // 4-neighbor BFS: cannot jump across solid black hand-drawn outlines!
    while (qHead < qTail) {
      const cur = queue[qHead++];
      removed[cur] = 1;
      data[cur * 4 + 3] = 0;

      const cx = cur % w;
      const cy = (cur - cx) / w;
      if (cx > 0) tryEnqueue(cur - 1);
      if (cx < w - 1) tryEnqueue(cur + 1);
      if (cy > 0) tryEnqueue(cur - w);
      if (cy < h - 1) tryEnqueue(cur + w);
    }

    // 1-pass soft fringe cleanup for JPEG compression halos directly touching removed background
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (removed[idx]) continue;
        const touchesBg =
          removed[idx - 1] || removed[idx + 1] || removed[idx - w] || removed[idx + w];
        if (!touchesBg) continue;
        const o = idx * 4;
        const r = data[o];
        const g = data[o + 1];
        const b = data[o + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        if (luma > 180 && max - min < 28) {
          // Softly blend edge halo without touching dark outlines or interior fur
          const factor = Math.max(0, Math.min(1, (238 - luma) / 58));
          data[o + 3] = Math.round(data[o + 3] * factor);
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
  }

  // Compute tight visible bounding box
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  const bounds =
    maxX >= minX && maxY >= minY
      ? { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
      : { x: 0, y: 0, w, h };

  return { id, canvas, width: w, height: h, bounds, wasFloodFilled };
}

export async function loadAllCatSprites(): Promise<Map<string, LoadedSprite>> {
  const baseUrl = import.meta.env.BASE_URL || './';
  const tasks = ALL_CATS.map(async (cat) => {
    const src = `${baseUrl}${cat.fileName}`;
    const img = await loadHtmlImage(src);
    const processed = processCharacterImage(cat.id, img);
    spriteMap.set(cat.id, processed);
  });
  await Promise.all(tasks);
  return spriteMap;
}

export function getCatSprite(id: string): LoadedSprite | undefined {
  return spriteMap.get(id);
}

export function getAllLoadedSprites(): LoadedSprite[] {
  return ALL_CATS.map((c) => spriteMap.get(c.id)).filter((s): s is LoadedSprite => Boolean(s));
}
