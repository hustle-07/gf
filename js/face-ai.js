/**
 * Optional In-Browser Neural Face AI Engine
 * Uses open-source MIT @vladmandic/face-api (TensorFlow.js) loaded lazily from jsDelivr CDN.
 * Computes real multi-face bounding boxes, 68-point facial landmarks, and 128-D face
 * recognition embeddings entirely client-side. Falls back gracefully if offline/blocked.
 */

const FACE_API_SCRIPT = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/dist/face-api.js';
const MODEL_BASE_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model';

let loadPromise = null;
let loaded = false;
let lastError = null;

export function getFaceAIStatus() {
  if (loaded) return { ready: true, loading: false, error: null };
  if (loadPromise) return { ready: false, loading: true, error: null };
  return { ready: false, loading: false, error: lastError };
}

function loadScript(src, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    if (window.faceapi) {
      resolve(window.faceapi);
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.crossOrigin = 'anonymous';
    const timer = setTimeout(() => {
      script.remove();
      reject(new Error('Script load timed out'));
    }, timeoutMs);
    script.onload = () => {
      clearTimeout(timer);
      if (window.faceapi) resolve(window.faceapi);
      else reject(new Error('faceapi global missing after load'));
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error('Could not reach jsDelivr CDN'));
    };
    document.head.appendChild(script);
  });
}

export async function loadFaceAIModels(onProgress) {
  if (loaded && window.faceapi) return window.faceapi;
  if (loadPromise) return loadPromise;

  lastError = null;
  loadPromise = (async () => {
    try {
      onProgress?.('Downloading face-api runtime…');
      const faceapi = await loadScript(FACE_API_SCRIPT);

      onProgress?.('Loading TinyFaceDetector weights…');
      await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_BASE_URL);

      onProgress?.('Loading 68-point landmark model…');
      await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_BASE_URL);

      onProgress?.('Loading 128-D recognition model…');
      await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_BASE_URL);

      loaded = true;
      onProgress?.('Neural Face AI ready');
      return faceapi;
    } catch (err) {
      lastError = err?.message || 'Failed to load AI models';
      loadPromise = null;
      throw err;
    }
  })();

  return loadPromise;
}

/**
 * Detect all faces, landmarks, and 128-D descriptors in an image/canvas.
 * Returns array sorted largest-first with normalized coordinates [0..1].
 */
export async function detectAllFacesNeural(img) {
  if (!loaded || !window.faceapi) return [];
  const faceapi = window.faceapi;
  const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.45 });
  const results = await faceapi
    .detectAllFaces(img, opts)
    .withFaceLandmarks()
    .withFaceDescriptors();

  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;

  return results
    .map((r) => {
      const box = r.detection.box;
      const padX = box.width * 0.22;
      const padY = box.height * 0.28;
      const x = Math.max(0, box.x - padX) / nw;
      const y = Math.max(0, box.y - padY) / nh;
      const w = Math.min(nw - Math.max(0, box.x - padX), box.width + padX * 2) / nw;
      const h = Math.min(nh - Math.max(0, box.y - padY), box.height + padY * 2) / nh;
      const rawBox = {
        x: box.x / nw,
        y: box.y / nh,
        w: box.width / nw,
        h: box.height / nh,
      };
      const landmarks = r.landmarks.positions.map((pt) => ({ x: pt.x / nw, y: pt.y / nh }));
      return {
        score: r.detection.score,
        crop: { x, y, w, h },
        rawBox,
        landmarks,
        descriptor: Array.from(r.descriptor),
        area: box.width * box.height,
      };
    })
    .sort((a, b) => b.area - a.area);
}

/**
 * Compute single best 128-D descriptor for a cropped face canvas or image.
 */
export async function extractFaceDescriptor(source) {
  if (!loaded || !window.faceapi) return null;
  const faceapi = window.faceapi;
  const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.35 });
  const det = await faceapi
    .detectSingleFace(source, opts)
    .withFaceLandmarks()
    .withFaceDescriptor();
  if (!det) return null;
  return {
    descriptor: Array.from(det.descriptor),
    score: det.detection.score,
  };
}

/**
 * Convert Euclidean distance between two 128-D face descriptors to a 0-100 similarity score.
 * Typical same-person distances: 0.25–0.55; different-person: 0.65–1.15.
 */
export function faceDescriptorSimilarity(descA, descB) {
  if (!descA || !descB || descA.length !== descB.length) return null;
  let sumSq = 0;
  for (let i = 0; i < descA.length; i++) {
    const d = descA[i] - descB[i];
    sumSq += d * d;
  }
  const dist = Math.sqrt(sumSq);
  // Smooth calibrated mapping: 0.0 -> 100%, 0.5 -> ~67%, 0.6 -> ~57%, 1.0 -> ~15%, >=1.2 -> 0%
  const sim = Math.max(0, Math.min(100, Math.round((1 - dist / 1.15) * 100)));
  return { similarity: sim, distance: Number(dist.toFixed(3)) };
}
