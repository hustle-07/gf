/**
 * Sherlock Visual Similarity Engine
 * Pure client-side perceptual hashing, color/luminance histograms,
 * image quality analysis, customizable weighted scoring, and native face framing.
 */

const HASH_SIZE = 8;

export const DEFAULT_WEIGHTS = {
  structure: 0.45, // dHash + aHash combined
  color: 0.25,
  lighting: 0.12,
  composition: 0.18,
};

/**
 * Load an image from URL or data URL with CORS safety fallback.
 */
export function loadImage(src, { allowAnonymous = true } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (allowAnonymous && !src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => {
      if (allowAnonymous && !src.startsWith('data:') && !src.startsWith('blob:')) {
        reject(new Error('CORS_OR_LOAD_ERROR'));
      } else {
        reject(new Error('IMAGE_LOAD_ERROR'));
      }
    };
    img.src = src;
  });
}

function samplePixels(source, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height).data;
}

export function computeDHash(source) {
  const w = HASH_SIZE + 1;
  const h = HASH_SIZE;
  const data = samplePixels(source, w, h);
  const bits = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < HASH_SIZE; x++) {
      const idxL = (y * w + x) * 4;
      const idxR = (y * w + x + 1) * 4;
      const lumaL = data[idxL] * 0.299 + data[idxL + 1] * 0.587 + data[idxL + 2] * 0.114;
      const lumaR = data[idxR] * 0.299 + data[idxR + 1] * 0.587 + data[idxR + 2] * 0.114;
      bits.push(lumaL < lumaR ? '1' : '0');
    }
  }
  return binaryToHex(bits.join(''));
}

export function computeAHash(source) {
  const data = samplePixels(source, HASH_SIZE, HASH_SIZE);
  const lumas = [];
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    const l = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    lumas.push(l);
    total += l;
  }
  const avg = total / lumas.length;
  return binaryToHex(lumas.map((v) => (v >= avg ? '1' : '0')).join(''));
}

export function computeHistograms(source) {
  const data = samplePixels(source, 48, 48);
  const rgb = new Float32Array(64);
  const luma = new Float32Array(16);
  const count = data.length / 4;

  for (let i = 0; i < data.length; i += 4) {
    const r = Math.min(3, data[i] >> 6);
    const g = Math.min(3, data[i + 1] >> 6);
    const b = Math.min(3, data[i + 2] >> 6);
    rgb[r * 16 + g * 4 + b] += 1;

    const l = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    luma[Math.min(15, Math.floor(l / 16))] += 1;
  }

  for (let i = 0; i < rgb.length; i++) rgb[i] /= count;
  for (let i = 0; i < luma.length; i++) luma[i] /= count;
  return { rgb: Array.from(rgb), luma: Array.from(luma) };
}

export function extractDominantPalette(source, maxColors = 5) {
  const data = samplePixels(source, 32, 32);
  const buckets = new Map();

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const key = `${Math.round(r / 32) * 32},${Math.round(g / 32) * 32},${Math.round(b / 32) * 32}`;
    const entry = buckets.get(key) || { count: 0, r: 0, g: 0, b: 0 };
    entry.count += 1;
    entry.r += r;
    entry.g += g;
    entry.b += b;
    buckets.set(key, entry);
  }

  return Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, maxColors)
    .map((e) => {
      const r = Math.min(255, Math.round(e.r / e.count));
      const g = Math.min(255, Math.round(e.g / e.count));
      const b = Math.min(255, Math.round(e.b / e.count));
      return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    });
}

export function analyzeImageQuality(source) {
  const w = 96;
  const h = 96;
  const data = samplePixels(source, w, h);
  const gray = new Float32Array(w * h);

  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    const l = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
    gray[i] = l;
    sum += l;
    sumSq += l * l;
  }

  const mean = sum / (w * h);
  const variance = Math.max(0, sumSq / (w * h) - mean * mean);
  const contrast = Math.sqrt(variance);

  let lapSum = 0;
  let lapSq = 0;
  let lapCount = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const c = gray[y * w + x];
      const lap =
        gray[(y - 1) * w + x] +
        gray[(y + 1) * w + x] +
        gray[y * w + (x - 1)] +
        gray[y * w + (x + 1)] -
        4 * c;
      lapSum += lap;
      lapSq += lap * lap;
      lapCount += 1;
    }
  }
  const lapMean = lapSum / lapCount;
  const sharpness = Math.sqrt(Math.max(0, lapSq / lapCount - lapMean * lapMean));

  const issues = [];
  if (mean < 52) issues.push('Image is quite dark — brighter lighting improves visual lookup.');
  if (mean > 218) issues.push('Image appears overexposed — highlights may reduce match detail.');
  if (contrast < 28) issues.push('Low contrast detected — try a clearer photo.');
  if (sharpness < 14) issues.push('Image may be soft or blurred — a sharper face crop helps.');

  let status = 'Optimal';
  if (issues.length >= 2) status = 'Needs review';
  else if (issues.length === 1) status = 'Fair';

  return {
    brightness: Math.round((mean / 255) * 100),
    contrast: Math.round(Math.min(100, (contrast / 85) * 100)),
    sharpness: Math.round(Math.min(100, (sharpness / 42) * 100)),
    status,
    issues,
  };
}

export function computeVisualSignature(source) {
  const dHash = computeDHash(source);
  const aHash = computeAHash(source);
  const histograms = computeHistograms(source);
  const palette = extractDominantPalette(source);
  const quality = analyzeImageQuality(source);
  const structure = computeStructureVector(source);
  return { dHash, aHash, histograms, palette, quality, structure };
}

function computeStructureVector(source) {
  const data = samplePixels(source, 16, 16);
  const vec = new Float32Array(256);
  let mean = 0;
  for (let i = 0; i < 256; i++) {
    const idx = i * 4;
    const l = data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114;
    vec[i] = l;
    mean += l;
  }
  mean /= 256;
  let norm = 0;
  for (let i = 0; i < 256; i++) {
    vec[i] -= mean;
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm) || 1;
  for (let i = 0; i < 256; i++) vec[i] /= norm;
  return Array.from(vec);
}

/**
 * Pure weighted score calculator (exported for live re-ranking and unit tests).
 */
export function computeWeightedOverall(metrics, weights = DEFAULT_WEIGHTS, neuralResult = null) {
  const wSum = (weights.structure + weights.color + weights.lighting + weights.composition) || 1;
  const structCombined = metrics.dHashSimilarity * 0.62 + metrics.aHashSimilarity * 0.38;
  const visualScore =
    (structCombined * weights.structure +
      metrics.colorSimilarity * weights.color +
      metrics.lightingSimilarity * weights.lighting +
      metrics.compositionSimilarity * weights.composition) /
    wSum;

  if (neuralResult && typeof neuralResult.similarity === 'number') {
    // When real 128-D face embeddings exist for both images, weight face recognition heavily
    return Math.max(0, Math.min(100, Math.round(neuralResult.similarity * 0.72 + visualScore * 0.28)));
  }
  return Math.max(0, Math.min(100, Math.round(visualScore)));
}

export function getConfidenceTier(score) {
  if (score >= 72) return { label: 'Strong', key: 'high' };
  if (score >= 50) return { label: 'Moderate', key: 'mid' };
  return { label: 'Low', key: 'low' };
}

/**
 * Compare two visual signatures and optionally incorporate a neural face-embedding result.
 */
export function compareSignatures(sigA, sigB, weights = DEFAULT_WEIGHTS, neuralResult = null) {
  const dDist = hammingDistanceHex(sigA.dHash, sigB.dHash);
  const aDist = hammingDistanceHex(sigA.aHash, sigB.aHash);

  const dScore = Math.max(0, (1 - dDist / 64) * 100);
  const aScore = Math.max(0, (1 - aDist / 64) * 100);
  const colorScore = bhattacharyyaSimilarity(sigA.histograms.rgb, sigB.histograms.rgb) * 100;
  const lumaScore = bhattacharyyaSimilarity(sigA.histograms.luma, sigB.histograms.luma) * 100;
  const structRaw = cosineSimilarity(sigA.structure, sigB.structure);
  const structScore = Math.max(0, Math.min(100, ((structRaw + 1) / 2) * 100));

  const metrics = {
    dHashSimilarity: Math.round(dScore),
    aHashSimilarity: Math.round(aScore),
    colorSimilarity: Math.round(colorScore),
    lightingSimilarity: Math.round(lumaScore),
    compositionSimilarity: Math.round(structScore),
    hammingDistance: dDist,
    faceSimilarity: neuralResult ? neuralResult.similarity : null,
    faceDistance: neuralResult ? neuralResult.distance : null,
  };

  return {
    ...metrics,
    overall: computeWeightedOverall(metrics, weights, neuralResult),
  };
}

export async function detectFaceRegion(img) {
  if (typeof window !== 'undefined' && 'FaceDetector' in window) {
    try {
      const detector = new window.FaceDetector({ maxDetectedFaces: 3, fastMode: true });
      const faces = await detector.detect(img);
      if (faces && faces.length > 0) {
        const largest = faces.sort(
          (a, b) => b.boundingBox.width * b.boundingBox.height - a.boundingBox.width * a.boundingBox.height
        )[0].boundingBox;
        const padX = largest.width * 0.22;
        const padY = largest.height * 0.28;
        const nw = img.naturalWidth || img.width;
        const nh = img.naturalHeight || img.height;
        const x = Math.max(0, largest.x - padX) / nw;
        const y = Math.max(0, largest.y - padY) / nh;
        const w = Math.min(nw, largest.width + padX * 2) / nw;
        const h = Math.min(nh, largest.height + padY * 2) / nh;
        return {
          x,
          y,
          w: Math.min(1 - x, w),
          h: Math.min(1 - y, h),
          method: 'FaceDetector API',
          count: faces.length,
        };
      }
    } catch {
      // Fall through to heuristic detector
    }
  }

  try {
    const sw = 64;
    const sh = 64;
    const data = samplePixels(img, sw, sh);
    let weightedX = 0;
    let weightedY = 0;
    let totalW = 0;
    let minX = sw, maxX = 0, minY = sh, maxY = 0;
    let hits = 0;

    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const idx = (y * sw + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;

        const isSkin = cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173 && luma > 45;
        if (isSkin) {
          const cx = (x / sw - 0.5) * 1.7;
          const cy = (y / sh - 0.4) * 1.6;
          const spatialWeight = Math.exp(-(cx * cx + cy * cy));
          if (spatialWeight > 0.28) {
            weightedX += x * spatialWeight;
            weightedY += y * spatialWeight;
            totalW += spatialWeight;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            hits += 1;
          }
        }
      }
    }

    if (hits > 24 && totalW > 0) {
      const cx = weightedX / totalW / sw;
      const cy = weightedY / totalW / sh;
      const boxSpan = Math.max(0.42, Math.min(0.68, Math.max((maxX - minX) / sw, (maxY - minY) / sh) * 1.05));
      const w = boxSpan;
      const h = boxSpan;
      const x = Math.max(0, Math.min(1 - w, cx - w / 2));
      const y = Math.max(0, Math.min(1 - h, cy - h * 0.48));
      return { x, y, w, h, method: 'Tone-guided framing', count: 1 };
    }
  } catch {
    // Tainted canvas or other error
  }

  const size = 0.62;
  return {
    x: (1 - size) / 2,
    y: Math.max(0.06, (1 - size) * 0.36),
    w: size,
    h: size,
    method: 'Center portrait guide',
    count: 0,
  };
}

export function binaryToHex(bits) {
  let hex = '';
  for (let i = 0; i < bits.length; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

export function hammingDistanceHex(hexA, hexB) {
  const len = Math.min(hexA.length, hexB.length);
  let dist = 0;
  for (let i = 0; i < len; i++) {
    let x = parseInt(hexA[i], 16) ^ parseInt(hexB[i], 16);
    while (x > 0) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

export function bhattacharyyaSimilarity(h1, h2) {
  let coeff = 0;
  const n = Math.min(h1.length, h2.length);
  for (let i = 0; i < n; i++) {
    coeff += Math.sqrt(Math.max(0, h1[i] * h2[i]));
  }
  return Math.max(0, Math.min(1, coeff));
}

export function cosineSimilarity(v1, v2) {
  let dot = 0;
  let n1 = 0;
  let n2 = 0;
  const n = Math.min(v1.length, v2.length);
  for (let i = 0; i < n; i++) {
    dot += v1[i] * v2[i];
    n1 += v1[i] * v1[i];
    n2 += v2[i] * v2[i];
  }
  const denom = Math.sqrt(n1) * Math.sqrt(n2);
  return denom === 0 ? 0 : dot / denom;
}

export function renderCroppedCanvas(img, cropNorm, rotationDeg = 0, outSize = 512) {
  const rotCanvas = document.createElement('canvas');
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  const swap = rotationDeg % 180 !== 0;
  rotCanvas.width = swap ? nh : nw;
  rotCanvas.height = swap ? nw : nh;
  const rctx = rotCanvas.getContext('2d');
  rctx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
  rctx.rotate((rotationDeg * Math.PI) / 180);
  rctx.drawImage(img, -nw / 2, -nh / 2, nw, nh);

  const sx = Math.max(0, Math.round(cropNorm.x * rotCanvas.width));
  const sy = Math.max(0, Math.round(cropNorm.y * rotCanvas.height));
  const sw = Math.max(1, Math.min(rotCanvas.width - sx, Math.round(cropNorm.w * rotCanvas.width)));
  const sh = Math.max(1, Math.min(rotCanvas.height - sy, Math.round(cropNorm.h * rotCanvas.height)));

  const aspect = sw / sh;
  let dw = outSize;
  let dh = outSize;
  if (aspect > 1) dh = Math.round(outSize / aspect);
  else dw = Math.round(outSize * aspect);

  const out = document.createElement('canvas');
  out.width = dw;
  out.height = dh;
  const octx = out.getContext('2d');
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, dw, dh);
  return out;
}
