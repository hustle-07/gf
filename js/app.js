/**
 * Sherlock v2 — Visual & Face Similarity Lookup Application
 * Ties together upload/camera/URL/batch intake, interactive face cropping,
 * optional 128-D neural Face AI (multi-face + 68-pt landmarks), perceptual
 * hashing, live weight tuning, overlay comparison, bookmarks, JSON/PDF export,
 * theme/incognito settings, PWA service worker, and private on-device history.
 */

import {
  loadImage,
  computeVisualSignature,
  compareSignatures,
  computeWeightedOverall,
  getConfidenceTier,
  detectFaceRegion,
  renderCroppedCanvas,
} from './similarity.js';
import {
  loadFaceAIModels,
  detectAllFacesNeural,
  extractFaceDescriptor,
  faceDescriptorSimilarity,
  getFaceAIStatus,
} from './face-ai.js';
import { SAMPLE_QUERIES, BUILTIN_ARCHIVE, WEB_SEARCH_ENGINES } from './samples.js';
import {
  loadHistory,
  saveHistoryEntry,
  deleteHistoryEntry,
  clearAllHistory,
  loadBookmarks,
  toggleBookmark,
  loadSettings,
  saveSettings,
  DEFAULT_SETTINGS,
  formatRelativeTime,
} from './storage.js';
import { FaceCropper } from './cropper.js';
import { buildSocialPivotLinks } from './social-parser.js';

const state = {
  view: 'upload',
  sourceImg: null,
  sourceLabel: 'Uploaded photo',
  sourceUrl: '',
  croppedCanvas: null,
  croppedDataUrl: '',
  querySignature: null,
  queryFaceDescriptor: null,
  detectedFaces: [],
  selectedFaceIdx: 0,
  archive: [...BUILTIN_ARCHIVE],
  archiveSignatures: new Map(),
  archiveDescriptors: new Map(),
  results: [],
  activeCategory: 'All',
  sortBy: 'overall',
  activeCompareItem: null,
  cameraStream: null,
  history: loadHistory(),
  bookmarks: new Set(loadBookmarks()),
  settings: loadSettings(),
  liveMode: false,
  liveProvider: '',
};

const els = {};

function cacheElements() {
  const ids = [
    'brand-home', 'nav-step-upload', 'nav-step-crop', 'nav-step-results',
    'btn-open-archive', 'btn-open-history', 'btn-open-settings', 'archive-count', 'history-count',
    'hero-engine-label', 'hero-privacy-label',
    'mode-tab-single', 'mode-tab-batch', 'panel-single-mode', 'panel-batch-mode',
    'view-upload', 'view-crop', 'view-scanning', 'view-results',
    'dropzone', 'file-input', 'btn-choose-file', 'btn-open-camera',
    'url-form', 'image-url-input', 'btn-load-url', 'url-feedback', 'sample-queries',
    'ai-status-chip', 'btn-enable-ai',
    'batch-file-input', 'btn-batch-select', 'btn-batch-demo',
    'batch-results-container', 'batch-summary-heading', 'batch-meta-count', 'batch-pairs-grid',
    'btn-change-photo', 'face-picker-bar', 'face-chips', 'toggle-landmarks',
    'cropper-stage', 'cropper-canvas', 'landmark-canvas', 'crop-box',
    'aspect-1-1', 'aspect-4-5', 'aspect-free', 'btn-auto-frame', 'btn-zoom-in', 'btn-zoom-out', 'btn-rotate',
    'detect-method-badge', 'crop-preview-canvas', 'metric-dimensions', 'metric-quality',
    'metric-sharpness', 'metric-brightness', 'crop-palette', 'quality-notes',
    'btn-run-search', 'inspector-archive-count',
    'scan-thumb', 'scan-stage-label', 'scan-heading', 'scan-progressbar', 'scan-progress-fill', 'scan-checklist',
    'result-query-thumb', 'result-dhash', 'result-mode-badge', 'results-meta-line',
    'btn-adjust-crop', 'btn-download-crop', 'btn-export-json', 'btn-print-report', 'btn-new-search',
    'btn-run-live-search', 'btn-copy-crop', 'handoff-note', 'web-engines-grid',
    'social-pivot-form', 'social-clue-input', 'social-pivot-links',
    'w-structure', 'w-color', 'w-lighting', 'w-composition',
    'w-val-structure', 'w-val-color', 'w-val-lighting', 'w-val-composition',
    'category-filters', 'saved-count', 'scoring-mode-badge', 'sort-select', 'results-grid',
    'camera-dialog', 'camera-video', 'camera-status', 'btn-capture-photo',
    'compare-dialog', 'compare-source-domain', 'compare-title',
    'cmp-mode-side', 'cmp-mode-overlay', 'compare-side-view', 'compare-overlay-view',
    'overlay-base-img', 'overlay-top-img', 'overlay-clip', 'overlay-divider', 'overlay-range',
    'compare-query-img', 'compare-match-img', 'compare-match-caption', 'compare-overall',
    'compare-tier-pill', 'compare-breakdown', 'compare-note', 'compare-query-hash',
    'compare-match-hash', 'compare-hamming', 'btn-compare-bookmark', 'btn-use-match-as-query',
    'history-dialog', 'history-list', 'btn-clear-history',
    'archive-dialog', 'archive-file-input', 'btn-add-archive', 'archive-summary-text', 'archive-grid',
    'settings-dialog', 'theme-light-btn', 'theme-dark-btn', 'toggle-incognito',
    'settings-api-endpoint', 'btn-test-api', 'settings-api-status',
    'settings-ai-desc', 'btn-settings-load-ai', 'btn-reset-weights',
    'toast',
  ];
  for (const id of ids) els[id] = document.getElementById(id);
}

let cropper = null;
let previewRaf = null;
let toastTimer = null;

function init() {
  cacheElements();
  applySettingsToUI();

  cropper = new FaceCropper(
    els['cropper-stage'],
    els['cropper-canvas'],
    els['crop-box'],
    () => {
      schedulePreviewUpdate();
      drawLandmarkOverlay();
    }
  );

  renderSamples();
  renderArchiveGrid();
  updateCounters();
  bindEvents();
  showView('upload');
  registerServiceWorker();

  if ('requestIdleCallback' in window) {
    requestIdleCallback(() => precomputeArchiveSignatures());
  } else {
    setTimeout(() => precomputeArchiveSignatures(), 350);
  }
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // ignore SW registration failure in restricted environments
    });
  }
}

function applySettingsToUI() {
  document.documentElement.setAttribute('data-theme', state.settings.theme);
  els['theme-light-btn'].classList.toggle('is-active', state.settings.theme === 'light');
  els['theme-dark-btn'].classList.toggle('is-active', state.settings.theme === 'dark');
  els['toggle-incognito'].checked = state.settings.incognito;
  els['hero-privacy-label'].textContent = state.settings.incognito ? 'Incognito (Paused)' : 'Local Browser Only';

  const w = state.settings.weights;
  for (const key of ['structure', 'color', 'lighting', 'composition']) {
    els[`w-${key}`].value = String(w[key]);
    els[`w-val-${key}`].textContent = String(w[key]);
  }
  els['settings-api-endpoint'].value = state.settings.apiEndpoint || '';
  els['settings-api-status'].textContent = state.settings.apiEndpoint
    ? `Configured: ${state.settings.apiEndpoint}`
    : 'Not configured — using local demo archive.';
}

function getNormalizedWeights() {
  const w = state.settings.weights;
  return {
    structure: w.structure / 100,
    color: w.color / 100,
    lighting: w.lighting / 100,
    composition: w.composition / 100,
  };
}

function bindEvents() {
  els['brand-home'].addEventListener('click', (e) => {
    e.preventDefault();
    showView('upload');
  });
  els['nav-step-upload'].addEventListener('click', () => showView('upload'));
  els['nav-step-crop'].addEventListener('click', () => {
    if (state.sourceImg) showView('crop');
  });
  els['nav-step-results'].addEventListener('click', () => {
    if (state.results.length > 0) showView('results');
  });

  // Intake mode tabs (Single vs Batch)
  [els['mode-tab-single'], els['mode-tab-batch']].forEach((tab) => {
    tab.addEventListener('click', () => {
      const mode = tab.dataset.mode;
      const isSingle = mode === 'single';
      els['mode-tab-single'].classList.toggle('is-active', isSingle);
      els['mode-tab-single'].setAttribute('aria-selected', String(isSingle));
      els['mode-tab-batch'].classList.toggle('is-active', !isSingle);
      els['mode-tab-batch'].setAttribute('aria-selected', String(!isSingle));
      els['panel-single-mode'].hidden = !isSingle;
      els['panel-batch-mode'].hidden = isSingle;
    });
  });

  // Upload interactions (btn-choose-file is a native <label for="file-input">)
  els['btn-open-camera'].addEventListener('click', (e) => {
    e.stopPropagation();
    openCameraModal();
  });
  els['dropzone'].addEventListener('click', (e) => {
    if (e.target.closest('button') || e.target.closest('label') || e.target === els['file-input']) {
      return;
    }
    els['file-input'].click();
  });
  els['dropzone'].addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      els['file-input'].click();
    }
  });
  els['dropzone'].addEventListener('dragover', (e) => {
    e.preventDefault();
    els['dropzone'].classList.add('is-dragover');
  });
  ['dragleave', 'drop'].forEach((evt) => {
    els['dropzone'].addEventListener(evt, (e) => {
      e.preventDefault();
      els['dropzone'].classList.remove('is-dragover');
    });
  });
  els['dropzone'].addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file && isLikelyImageFile(file)) handleFileSelection(file);
    else showToast('Please drop an image file (JPG, PNG, WebP, or AVIF).');
  });
  els['file-input'].addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleFileSelection(file);
    setTimeout(() => { e.target.value = ''; }, 0);
  });

  window.addEventListener('paste', (e) => {
    if (document.activeElement?.tagName === 'INPUT') return;
    const items = e.clipboardData?.items || [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          handleFileSelection(file, 'Pasted image');
          showToast('Image loaded from clipboard.');
          break;
        }
      }
    }
  });

  els['url-form'].addEventListener('submit', (e) => {
    e.preventDefault();
    handleUrlSubmit();
  });

  // Neural AI load triggers
  els['btn-enable-ai'].addEventListener('click', () => handleEnableNeuralAI());
  els['btn-settings-load-ai'].addEventListener('click', () => handleEnableNeuralAI());

  // Batch scanner (btn-batch-select is a native <label for="batch-file-input">)
  els['batch-file-input'].addEventListener('change', (e) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    setTimeout(() => { e.target.value = ''; }, 0);
    handleBatchFiles(files);
  });
  els['btn-batch-demo'].addEventListener('click', () => runBatchDemo());

  // Cropper controls
  els['btn-change-photo'].addEventListener('click', () => showView('upload'));
  [els['aspect-1-1'], els['aspect-4-5'], els['aspect-free']].forEach((btn) => {
    btn.addEventListener('click', () => {
      [els['aspect-1-1'], els['aspect-4-5'], els['aspect-free']].forEach((b) => b.classList.remove('is-selected'));
      btn.classList.add('is-selected');
      const val = btn.dataset.aspect;
      cropper.setAspect(val === 'free' ? null : parseFloat(val));
      schedulePreviewUpdate();
    });
  });
  els['btn-auto-frame'].addEventListener('click', () => runAutoFrame());
  els['btn-zoom-in'].addEventListener('click', () => cropper.scaleCrop(0.88));
  els['btn-zoom-out'].addEventListener('click', () => cropper.scaleCrop(1.14));
  els['btn-rotate'].addEventListener('click', () => {
    cropper.rotate(90);
    drawLandmarkOverlay();
  });
  els['toggle-landmarks'].addEventListener('change', () => drawLandmarkOverlay());
  els['btn-run-search'].addEventListener('click', () => runVisualSearch());

  // Results controls
  els['btn-adjust-crop'].addEventListener('click', () => showView('crop'));
  els['btn-new-search'].addEventListener('click', () => showView('upload'));
  els['btn-download-crop'].addEventListener('click', () => downloadCroppedImage());
  els['btn-export-json'].addEventListener('click', () => exportReportJson());
  els['btn-print-report'].addEventListener('click', () => window.print());
  els['btn-run-live-search'].addEventListener('click', () => runLiveWebSearch());
  els['btn-copy-crop'].addEventListener('click', () => copyCroppedImage());
  els['social-pivot-form'].addEventListener('submit', (e) => {
    e.preventDefault();
    renderSocialPivotLinks();
  });

  // Weight sliders — live re-rank without re-scanning
  for (const key of ['structure', 'color', 'lighting', 'composition']) {
    els[`w-${key}`].addEventListener('input', (e) => {
      const val = Number(e.target.value);
      state.settings.weights[key] = val;
      els[`w-val-${key}`].textContent = String(val);
      saveSettings(state.settings);
      if (state.results.length > 0) rerankResults();
    });
  }

  els['category-filters'].addEventListener('click', (e) => {
    const tab = e.target.closest('.filter-tab');
    if (!tab) return;
    state.activeCategory = tab.dataset.category;
    els['category-filters'].querySelectorAll('.filter-tab').forEach((t) => {
      const active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
    });
    renderResultsGrid();
  });

  els['sort-select'].addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    renderResultsGrid();
  });

  // Modals & close handlers
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dlg = document.getElementById(btn.dataset.close);
      if (dlg?.open) dlg.close();
    });
  });
  document.querySelectorAll('dialog').forEach((dlg) => {
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) dlg.close();
    });
  });
  els['camera-dialog'].addEventListener('close', () => stopCameraStream());
  els['btn-capture-photo'].addEventListener('click', () => captureCameraFrame());

  // Compare view mode toggle + overlay slider
  els['cmp-mode-side'].addEventListener('click', () => setCompareViewMode('side'));
  els['cmp-mode-overlay'].addEventListener('click', () => setCompareViewMode('overlay'));
  els['overlay-range'].addEventListener('input', (e) => {
    const pct = Number(e.target.value);
    els['overlay-clip'].style.clipPath = `inset(0 ${100 - pct}% 0 0)`;
    els['overlay-divider'].style.left = `${pct}%`;
  });
  els['btn-compare-bookmark'].addEventListener('click', () => {
    if (!state.activeCompareItem) return;
    toggleBookmarkForId(state.activeCompareItem.id);
    els['btn-compare-bookmark'].textContent = state.bookmarks.has(state.activeCompareItem.id)
      ? 'Saved ★'
      : 'Save match';
  });
  els['btn-use-match-as-query'].addEventListener('click', () => {
    if (!state.activeCompareItem) return;
    const item = state.activeCompareItem;
    els['compare-dialog'].close();
    loadQueryFromSrc(item.src, item.title, '');
  });

  // History
  els['btn-open-history'].addEventListener('click', () => {
    renderHistoryList();
    els['history-dialog'].showModal();
  });
  els['btn-clear-history'].addEventListener('click', () => {
    state.history = clearAllHistory();
    updateCounters();
    renderHistoryList();
    showToast('Local search history cleared.');
  });

  // Archive (btn-add-archive is a native <label for="archive-file-input">)
  els['btn-open-archive'].addEventListener('click', () => {
    renderArchiveGrid();
    els['archive-dialog'].showModal();
  });
  els['archive-file-input'].addEventListener('change', (e) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    setTimeout(() => { e.target.value = ''; }, 0);
    handleAddArchiveFiles(files);
  });

  // Settings
  els['btn-open-settings'].addEventListener('click', () => {
    applySettingsToUI();
    els['settings-dialog'].showModal();
  });
  els['theme-light-btn'].addEventListener('click', () => {
    state.settings.theme = 'light';
    saveSettings(state.settings);
    applySettingsToUI();
  });
  els['theme-dark-btn'].addEventListener('click', () => {
    state.settings.theme = 'dark';
    saveSettings(state.settings);
    applySettingsToUI();
  });
  els['toggle-incognito'].addEventListener('change', (e) => {
    state.settings.incognito = e.target.checked;
    saveSettings(state.settings);
    applySettingsToUI();
    showToast(e.target.checked ? 'Incognito mode enabled — history paused.' : 'Local history resumed.');
  });
  els['settings-api-endpoint'].addEventListener('change', (e) => {
    state.settings.apiEndpoint = e.target.value.trim();
    saveSettings(state.settings);
    els['settings-api-status'].textContent = state.settings.apiEndpoint
      ? `Saved: ${state.settings.apiEndpoint}`
      : 'Not configured — using local demo archive.';
  });
  els['btn-test-api'].addEventListener('click', () => testLiveApiConnection());
  els['btn-reset-weights'].addEventListener('click', () => {
    state.settings.weights = structuredClone(DEFAULT_SETTINGS.weights);
    saveSettings(state.settings);
    applySettingsToUI();
    if (state.results.length > 0) rerankResults();
    showToast('Ranking weights reset to defaults.');
  });
}

async function handleEnableNeuralAI() {
  const status = getFaceAIStatus();
  if (status.ready) {
    showToast('Neural Face AI is already active.');
    return;
  }
  els['btn-enable-ai'].disabled = true;
  els['btn-settings-load-ai'].disabled = true;
  els['ai-status-chip'].textContent = 'Loading…';
  try {
    await loadFaceAIModels((msg) => {
      els['btn-enable-ai'].textContent = 'Loading…';
      els['settings-ai-desc'].textContent = msg;
    });
    els['ai-status-chip'].textContent = 'Active · 128-D';
    els['ai-status-chip'].classList.add('is-ready');
    els['btn-enable-ai'].textContent = 'AI Ready';
    els['btn-settings-load-ai'].textContent = 'Active';
    els['hero-engine-label'].textContent = 'Neural 128-D + dHash';
    els['scoring-mode-badge'].textContent = 'Neural 128-D + pixel scoring';
    els['settings-ai-desc'].textContent = 'Neural Face AI is active. Multi-face detection, 68-pt landmarks, and 128-D embeddings run locally.';
    showToast('Neural Face AI enabled — 128-D matching ready.');
    if (state.sourceImg && state.view === 'crop') {
      await runAutoFrame(true);
    }
  } catch (err) {
    els['btn-enable-ai'].disabled = false;
    els['btn-settings-load-ai'].disabled = false;
    els['btn-enable-ai'].textContent = 'Retry AI';
    els['btn-settings-load-ai'].textContent = 'Retry';
    els['ai-status-chip'].textContent = 'Offline fallback';
    els['settings-ai-desc'].textContent = `Could not load external AI models (${err.message}). Continuing with on-device perceptual hashing.`;
    showToast('AI models unavailable offline — continuing with hash mode.');
  }
}

function showView(name) {
  state.view = name;
  els['view-upload'].hidden = name !== 'upload';
  els['view-crop'].hidden = name !== 'crop';
  els['view-scanning'].hidden = name !== 'scanning';
  els['view-results'].hidden = name !== 'results';

  els['nav-step-upload'].classList.toggle('is-active', name === 'upload');
  els['nav-step-crop'].classList.toggle('is-active', name === 'crop' || name === 'scanning');
  els['nav-step-results'].classList.toggle('is-active', name === 'results');

  els['nav-step-crop'].disabled = !state.sourceImg;
  els['nav-step-results'].disabled = state.results.length === 0;

  if (name === 'crop') {
    requestAnimationFrame(() => {
      cropper.render();
      drawLandmarkOverlay();
      schedulePreviewUpdate();
    });
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderSamples() {
  els['sample-queries'].innerHTML = '';
  for (const sample of SAMPLE_QUERIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sample-btn';
    btn.id = `sample-${sample.id}`;
    btn.innerHTML = `<img src="${sample.src}" alt="${sample.label}" /><span>${sample.label}</span>`;
    btn.addEventListener('click', () => loadQueryFromSrc(sample.src, sample.label, ''));
    els['sample-queries'].appendChild(btn);
  }
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif|jfif|heic|heif|tiff?)$/i;

function isLikelyImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  if (file.name && IMAGE_EXT_RE.test(file.name)) return true;
  // Some mobile gallery pickers omit both MIME type and extension; attempt decode
  return !file.type;
}

async function readNormalizedImageFile(file, maxDim = 1600) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl, { allowAnonymous: false });
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    if (!nw || !nh) throw new Error('Empty image dimensions');
    const scale = Math.min(1, maxDim / Math.max(nw, nh));
    const outW = Math.max(1, Math.round(nw * scale));
    const outH = Math.max(1, Math.round(nh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, outW, outH);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    return { img: await loadImage(dataUrl, { allowAnonymous: false }), dataUrl };
  } catch (err) {
    // Fallback to FileReader for unusual formats
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (ev) => resolve(ev.target.result);
        reader.onerror = () => reject(new Error('FileReader failed'));
        reader.readAsDataURL(file);
      });
      return { img: await loadImage(dataUrl, { allowAnonymous: false }), dataUrl };
    } catch {
      throw err;
    }
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function handleFileSelection(file, overrideLabel = null) {
  if (!isLikelyImageFile(file)) {
    showToast('Please select a valid image file (JPG, PNG, WebP, or AVIF).');
    return;
  }
  const label = overrideLabel || (file.name || '').replace(/\.[^.]+$/, '') || 'Uploaded photo';
  showToast('Loading photo…');
  try {
    const { img } = await readNormalizedImageFile(file);
    await enterCropWithImage(img, label, '');
  } catch {
    showToast('Could not decode this photo format. Try JPG, PNG, or WebP.');
  }
}

async function handleUrlSubmit() {
  const raw = els['image-url-input'].value.trim();
  els['url-feedback'].textContent = '';

  if (!raw) {
    els['url-feedback'].textContent = 'Enter a direct http:// or https:// image URL.';
    return;
  }

  let parsed;
  try {
    parsed = new URL(raw);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid protocol');
  } catch {
    els['url-feedback'].textContent = 'Please enter a valid http(s) URL.';
    return;
  }

  els['btn-load-url'].disabled = true;
  els['btn-load-url'].textContent = 'Loading…';
  try {
    const img = await loadImage(parsed.href, { allowAnonymous: true });
    await enterCropWithImage(img, parsed.hostname, parsed.href);
  } catch {
    els['url-feedback'].textContent = 'That server blocked direct image reading (CORS). Direct web search links are ready below.';
    state.sourceUrl = parsed.href;
    state.sourceLabel = parsed.hostname;
    renderDirectUrlFallbackEngines(parsed.href);
  } finally {
    els['btn-load-url'].disabled = false;
    els['btn-load-url'].textContent = 'Load';
  }
}

function renderDirectUrlFallbackEngines(url) {
  const existing = document.getElementById('url-fallback-links');
  if (existing) existing.remove();
  const box = document.createElement('div');
  box.id = 'url-fallback-links';
  box.style.marginTop = '0.6rem';
  box.style.display = 'flex';
  box.style.flexWrap = 'wrap';
  box.style.gap = '0.4rem';
  for (const eng of WEB_SEARCH_ENGINES) {
    const a = document.createElement('a');
    a.href = eng.byUrlTemplate(url);
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.className = 'btn-secondary btn-sm';
    a.style.textDecoration = 'none';
    a.textContent = `${eng.name} ↗`;
    box.appendChild(a);
  }
  els['url-feedback'].insertAdjacentElement('afterend', box);
}

async function loadQueryFromSrc(src, label, externalUrl = '') {
  try {
    const img = await loadImage(src, { allowAnonymous: !src.startsWith('data:') && !src.startsWith('./') });
    await enterCropWithImage(img, label, externalUrl);
  } catch {
    showToast('Could not load that image. Try uploading a local file instead.');
  }
}

async function enterCropWithImage(img, label, externalUrl = '') {
  state.sourceImg = img;
  state.sourceLabel = label;
  state.sourceUrl = externalUrl;
  state.activeCategory = 'All';
  state.detectedFaces = [];
  state.selectedFaceIdx = 0;
  state.queryFaceDescriptor = null;

  [els['aspect-1-1'], els['aspect-4-5'], els['aspect-free']].forEach((b) => b.classList.remove('is-selected'));
  els['aspect-1-1'].classList.add('is-selected');
  cropper.setAspect(1);

  showView('crop');
  cropper.setImage(img);
  await runAutoFrame(true);
}

async function runAutoFrame(silent = false) {
  if (!state.sourceImg) return;
  els['detect-method-badge'].textContent = 'Framing…';

  if (getFaceAIStatus().ready) {
    try {
      const faces = await detectAllFacesNeural(state.sourceImg);
      if (faces.length > 0) {
        state.detectedFaces = faces;
        state.selectedFaceIdx = 0;
        renderFacePickerBar();
        selectDetectedFace(0, silent);
        els['detect-method-badge'].textContent = `Neural AI (${faces.length} face${faces.length === 1 ? '' : 's'})`;
        return;
      }
    } catch {
      // fall through to heuristic
    }
  }

  state.detectedFaces = [];
  els['face-picker-bar'].hidden = true;
  drawLandmarkOverlay();

  const region = await detectFaceRegion(state.sourceImg);
  cropper.setCrop({ x: region.x, y: region.y, w: region.w, h: region.h });
  cropper.setAspect(cropper.aspect);
  els['detect-method-badge'].textContent = region.method;
  schedulePreviewUpdate();
  if (!silent) showToast(`Framed using ${region.method}.`);
}

function renderFacePickerBar() {
  if (state.detectedFaces.length === 0) {
    els['face-picker-bar'].hidden = true;
    return;
  }
  els['face-picker-bar'].hidden = false;
  els['face-chips'].innerHTML = '';
  state.detectedFaces.forEach((f, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `face-chip ${idx === state.selectedFaceIdx ? 'is-active' : ''}`;
    btn.textContent = `Face ${idx + 1} (${Math.round(f.score * 100)}%)`;
    btn.addEventListener('click', () => selectDetectedFace(idx, false));
    els['face-chips'].appendChild(btn);
  });
}

function selectDetectedFace(idx, silent = false) {
  const f = state.detectedFaces[idx];
  if (!f) return;
  state.selectedFaceIdx = idx;
  state.queryFaceDescriptor = f.descriptor;
  cropper.setCrop(f.crop);
  cropper.setAspect(cropper.aspect);
  els['face-chips'].querySelectorAll('.face-chip').forEach((c, i) => {
    c.classList.toggle('is-active', i === idx);
  });
  drawLandmarkOverlay();
  schedulePreviewUpdate();
  if (!silent) showToast(`Selected Face ${idx + 1}.`);
}

function drawLandmarkOverlay() {
  const canvas = els['landmark-canvas'];
  if (!canvas || !cropper || !state.sourceImg) return;
  const dr = cropper.displayRect;
  const show = els['toggle-landmarks'].checked && state.detectedFaces.length > 0 && cropper.rotation === 0;
  canvas.width = dr.width;
  canvas.height = dr.height;
  canvas.style.width = `${dr.width}px`;
  canvas.style.height = `${dr.height}px`;
  canvas.style.left = `${dr.left}px`;
  canvas.style.top = `${dr.top}px`;

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, dr.width, dr.height);
  if (!show) return;

  const face = state.detectedFaces[state.selectedFaceIdx];
  if (!face || !face.landmarks) return;

  ctx.fillStyle = '#fb923c';
  for (const pt of face.landmarks) {
    ctx.beginPath();
    ctx.arc(pt.x * dr.width, pt.y * dr.height, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function schedulePreviewUpdate() {
  if (previewRaf) cancelAnimationFrame(previewRaf);
  previewRaf = requestAnimationFrame(() => updateCropPreview());
}

function updateCropPreview() {
  if (!state.sourceImg) return;
  const { crop, rotation } = cropper.getState();
  const canvas = renderCroppedCanvas(state.sourceImg, crop, rotation, 220);
  state.croppedCanvas = renderCroppedCanvas(state.sourceImg, crop, rotation, 512);

  const preview = els['crop-preview-canvas'];
  preview.width = canvas.width;
  preview.height = canvas.height;
  preview.getContext('2d').drawImage(canvas, 0, 0);

  const nw = rotation % 180 !== 0 ? state.sourceImg.naturalHeight : state.sourceImg.naturalWidth;
  const nh = rotation % 180 !== 0 ? state.sourceImg.naturalWidth : state.sourceImg.naturalHeight;
  const sig = computeVisualSignature(canvas);

  els['metric-dimensions'].textContent = `${Math.round(crop.w * nw)}×${Math.round(crop.h * nh)}px`;
  els['metric-quality'].textContent = sig.quality.status;
  els['metric-sharpness'].textContent = `${sig.quality.sharpness}%`;
  els['metric-brightness'].textContent = `${sig.quality.brightness}%`;

  els['crop-palette'].innerHTML = sig.palette
    .map((hex) => `<span class="palette-swatch" style="background:${hex}" title="${hex}"></span>`)
    .join('');

  if (sig.quality.issues.length === 0) {
    els['quality-notes'].textContent = 'Clear lighting, contrast, and sharpness for visual matching.';
    els['quality-notes'].classList.add('is-optimal');
  } else {
    els['quality-notes'].textContent = sig.quality.issues[0];
    els['quality-notes'].classList.remove('is-optimal');
  }
}

async function precomputeArchiveSignatures() {
  const aiReady = getFaceAIStatus().ready;
  for (const item of state.archive) {
    const needSig = !state.archiveSignatures.has(item.id);
    const needDesc = aiReady && !state.archiveDescriptors.has(item.id);
    if (!needSig && !needDesc) continue;
    try {
      const img = await loadImage(item.src, { allowAnonymous: false });
      if (needSig) state.archiveSignatures.set(item.id, computeVisualSignature(img));
      if (needDesc) {
        const res = await extractFaceDescriptor(img);
        state.archiveDescriptors.set(item.id, res ? res.descriptor : null);
      }
    } catch {
      // ignore failed item
    }
  }
}

async function runVisualSearch() {
  if (!state.sourceImg || !cropper) return;
  const { crop, rotation } = cropper.getState();
  const fullCropCanvas = renderCroppedCanvas(state.sourceImg, crop, rotation, 512);
  const thumbCanvas = renderCroppedCanvas(state.sourceImg, crop, rotation, 160);

  state.croppedCanvas = fullCropCanvas;
  state.croppedDataUrl = fullCropCanvas.toDataURL('image/jpeg', 0.9);
  const historyThumbUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);

  els['scan-thumb'].src = state.croppedDataUrl;
  showView('scanning');

  const steps = [
    { label: 'Step 1 of 4 · Normalizing image', heading: 'Preparing cropped frame…', pct: 25, phase: 0 },
    { label: 'Step 2 of 4 · Perceptual hashing', heading: 'Computing dHash & aHash…', pct: 55, phase: 1 },
    { label: 'Step 3 of 4 · Feature profiling', heading: getFaceAIStatus().ready ? 'Extracting 128-D face vectors…' : 'Extracting color & structure…', pct: 80, phase: 2 },
    { label: 'Step 4 of 4 · Ranking matches', heading: 'Comparing local archive…', pct: 100, phase: 3 },
  ];

  const setScanStep = (s) => {
    els['scan-stage-label'].textContent = s.label;
    els['scan-heading'].textContent = s.heading;
    els['scan-progress-fill'].style.width = `${s.pct}%`;
    els['scan-progressbar'].setAttribute('aria-valuenow', String(s.pct));
    els['scan-checklist'].querySelectorAll('li').forEach((li) => {
      const p = Number(li.dataset.phase);
      li.classList.toggle('is-done', p < s.phase);
      li.classList.toggle('is-current', p === s.phase);
    });
  };

  setScanStep(steps[0]);
  await sleep(220);

  setScanStep(steps[1]);
  const querySig = computeVisualSignature(fullCropCanvas);
  state.querySignature = querySig;
  await sleep(240);

  setScanStep(steps[2]);
  if (getFaceAIStatus().ready) {
    if (!state.queryFaceDescriptor) {
      const ext = await extractFaceDescriptor(fullCropCanvas);
      state.queryFaceDescriptor = ext ? ext.descriptor : null;
    }
  }
  await precomputeArchiveSignatures();
  await sleep(220);

  setScanStep(steps[3]);
  const weights = getNormalizedWeights();
  const ranked = [];
  for (const item of state.archive) {
    const targetSig = state.archiveSignatures.get(item.id);
    if (!targetSig) continue;
    let neuralResult = null;
    if (state.queryFaceDescriptor && state.archiveDescriptors.get(item.id)) {
      neuralResult = faceDescriptorSimilarity(
        state.queryFaceDescriptor,
        state.archiveDescriptors.get(item.id)
      );
    }
    const scores = compareSignatures(querySig, targetSig, weights, neuralResult);
    ranked.push({
      ...item,
      scores,
      dHash: targetSig.dHash,
      neuralResult,
    });
  }
  ranked.sort((a, b) => b.scores.overall - a.scores.overall);
  state.liveMode = false;
  state.liveProvider = '';
  state.results = ranked;
  els['scoring-mode-badge'].textContent = state.queryFaceDescriptor
    ? 'Neural 128-D + pixel scoring'
    : 'Real client-side pixel scoring';
  await sleep(200);

  // Save on-device history unless incognito mode is active
  if (!state.settings.incognito) {
    state.history = saveHistoryEntry({
      id: `scan-${Date.now()}`,
      label: state.sourceLabel,
      dHash: querySig.dHash,
      timestamp: Date.now(),
      matchCount: ranked.length,
      topScore: ranked[0]?.scores.overall ?? 0,
      thumb: historyThumbUrl,
    });
  }
  updateCounters();

  els['result-query-thumb'].src = state.croppedDataUrl;
  els['result-dhash'].textContent = querySig.dHash;
  els['result-mode-badge'].textContent = state.queryFaceDescriptor ? '· Neural 128-D' : '';
  els['results-meta-line'].textContent = `Scored against ${ranked.length} reference images · Top visual match ${ranked[0]?.scores.overall ?? 0}%`;

  renderWebEngines();
  resetFilterTabs();
  renderResultsGrid();
  showView('results');
}

function rerankResults() {
  const weights = getNormalizedWeights();
  for (const item of state.results) {
    item.scores.overall = computeWeightedOverall(item.scores, weights, item.neuralResult);
  }
  state.results.sort((a, b) => b.scores.overall - a.scores.overall);
  els['results-meta-line'].textContent = `Live re-ranked across ${state.results.length} images · Top match ${state.results[0]?.scores.overall ?? 0}%`;
  renderResultsGrid();
}

function resetFilterTabs() {
  state.activeCategory = 'All';
  els['category-filters'].querySelectorAll('.filter-tab').forEach((t) => {
    const active = t.dataset.category === 'All';
    t.classList.toggle('is-active', active);
    t.setAttribute('aria-selected', String(active));
  });
}

function renderWebEngines() {
  const hasUrl = Boolean(state.sourceUrl && /^https?:\/\//.test(state.sourceUrl));
  els['handoff-note'].textContent = hasUrl
    ? 'Direct links pass your image URL straight to each reverse-image engine, or click Run Live Web Search with a configured proxy.'
    : 'Finding public Instagram or social profiles from a face requires a server-side visual search index. Copy or download your crop for free engines below, or configure an authorized API proxy in Settings.';

  els['web-engines-grid'].innerHTML = '';
  for (const engine of WEB_SEARCH_ENGINES) {
    const href = hasUrl ? engine.byUrlTemplate(state.sourceUrl) : engine.uploadUrl;
    const a = document.createElement('a');
    a.className = 'engine-link';
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.innerHTML = `
      <span class="engine-link-top">
        <span>${engine.name}</span>
        <span>${hasUrl ? 'Open URL ↗' : 'Open ↗'}</span>
      </span>
      <small>${engine.description}</small>
    `;
    els['web-engines-grid'].appendChild(a);
  }
}

function renderSocialPivotLinks() {
  const clue = els['social-clue-input'].value.trim();
  const links = buildSocialPivotLinks(clue);
  if (links.length === 0) {
    els['social-pivot-links'].hidden = true;
    showToast('Enter a name or @handle clue first.');
    return;
  }
  els['social-pivot-links'].innerHTML = '';
  for (const link of links) {
    const a = document.createElement('a');
    a.className = 'btn-secondary btn-sm';
    a.href = link.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = `${link.name} ↗`;
    els['social-pivot-links'].appendChild(a);
  }
  els['social-pivot-links'].hidden = false;
}

async function testLiveApiConnection() {
  const raw = els['settings-api-endpoint'].value.trim();
  if (!raw) {
    els['settings-api-status'].textContent = 'Enter a proxy URL (e.g. http://127.0.0.1:8787/api/search).';
    return;
  }
  state.settings.apiEndpoint = raw;
  saveSettings(state.settings);
  els['btn-test-api'].disabled = true;
  els['settings-api-status'].textContent = 'Checking endpoint…';

  try {
    const healthUrl = raw.endsWith('/api/search') ? raw.replace(/\/api\/search$/, '/api/health') : raw;
    const resp = await fetch(healthUrl);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const active = Object.entries(data.providers || {}).filter(([, on]) => on).map(([k]) => k);
    els['settings-api-status'].textContent = active.length > 0
      ? `Connected — active provider(s): ${active.join(', ')}.`
      : 'Proxy reachable, but no API key set (GOOGLE_VISION_API_KEY or SERPAPI_KEY).';
  } catch (err) {
    els['settings-api-status'].textContent = `Could not reach endpoint (${err.message}).`;
  } finally {
    els['btn-test-api'].disabled = false;
  }
}

async function runLiveWebSearch() {
  const endpoint = (state.settings.apiEndpoint || '').trim();
  if (!endpoint) {
    applySettingsToUI();
    els['settings-dialog'].showModal();
    els['settings-api-status'].textContent = 'Configure a live search proxy URL (with GOOGLE_VISION_API_KEY or SERPAPI_KEY) to search Instagram & the public web.';
    return;
  }
  if (!state.croppedDataUrl) {
    showToast('Upload and frame a photo first.');
    return;
  }

  els['btn-run-live-search'].disabled = true;
  els['btn-run-live-search'].textContent = 'Searching web…';
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: state.croppedDataUrl,
        imageUrl: state.sourceUrl || undefined,
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || `HTTP ${resp.status}`);
    }
    state.liveMode = true;
    state.liveProvider = data.provider || 'live-api';
    state.results = Array.isArray(data.matches) ? data.matches : [];
    els['scoring-mode-badge'].textContent = `Live Web API (${state.liveProvider})`;
    els['result-mode-badge'].textContent = '· Live Web';
    const igCount = state.results.filter((r) => r.category === 'Instagram').length;
    els['results-meta-line'].textContent = `Found ${state.results.length} public web matches (${igCount} Instagram) via ${state.liveProvider}`;
    resetFilterTabs();
    renderResultsGrid();
    showToast(`Loaded ${state.results.length} live web matches.`);
  } catch (err) {
    showToast(`Live search failed: ${err.message}`);
  } finally {
    els['btn-run-live-search'].disabled = false;
    els['btn-run-live-search'].textContent = 'Run Live Web Search';
  }
}

function toggleBookmarkForId(id) {
  state.bookmarks = new Set(toggleBookmark(id));
  updateCounters();
  renderResultsGrid();
  showToast(state.bookmarks.has(id) ? 'Match saved to bookmarks.' : 'Removed from saved matches.');
}

function renderResultsGrid() {
  const filtered = state.results.filter((item) => {
    if (state.activeCategory === 'All') return true;
    if (state.activeCategory === 'Saved') return state.bookmarks.has(item.id);
    return item.category === state.activeCategory;
  });

  filtered.sort((a, b) => ((b.scores[state.sortBy] ?? -1) - (a.scores[state.sortBy] ?? -1)));

  els['results-grid'].innerHTML = '';
  if (filtered.length === 0) {
    if (state.activeCategory === 'Saved') {
      els['results-grid'].innerHTML = '<div class="empty-state">No saved matches yet. Tap the star icon on any match card to bookmark it here.</div>';
    } else if (state.activeCategory === 'Instagram' && !state.liveMode) {
      els['results-grid'].innerHTML = '<div class="empty-state">Local demo mode does not scrape Instagram. Configure an authorized visual-search proxy in <strong>Settings</strong> and click <strong>Run Live Web Search</strong>, or use the public web engines above.</div>';
    } else {
      els['results-grid'].innerHTML = `<div class="empty-state">No matches in the <strong>${state.activeCategory}</strong> category. Try switching back to <strong>All</strong>.</div>`;
    }
    return;
  }

  for (const item of filtered) {
    const pct = item.scores.overall;
    const tier = getConfidenceTier(pct);
    const saved = state.bookmarks.has(item.id);
    const isIg = item.category === 'Instagram';
    const card = document.createElement('article');
    card.className = 'match-card';
    card.innerHTML = `
      <div class="match-media">
        <img src="${item.src}" alt="${item.title}" loading="lazy" />
        <span class="match-category-tag ${isIg ? 'is-instagram' : ''}">${item.category}</span>
        <span class="match-score-tag">${pct}% match</span>
        <button type="button" class="match-bookmark-btn ${saved ? 'is-saved' : ''}" data-bookmark="${item.id}" aria-label="${saved ? 'Remove bookmark' : 'Save match'}" title="${saved ? 'Saved' : 'Save match'}">
          ${saved ? '★' : '☆'}
        </button>
      </div>
      <div class="match-body">
        <div class="match-domain-row">
          <span class="match-domain">${item.sourceDomain}</span>
          <span class="tier-pill ${tier.key}">${tier.label}</span>
        </div>
        ${item.handle ? `<span class="match-handle">${item.handle}</span>` : ''}
        <h3 class="match-title">${item.title}</h3>
        <div class="match-meter" aria-hidden="true">
          <div class="match-meter-fill ${tier.key === 'high' ? '' : `is-${tier.key}`}" style="width:${pct}%"></div>
        </div>
        <div class="match-subscores">
          ${item.isLive
            ? `<span>${item.captured || 'Live match'}</span><span>${item.isProfile ? 'Profile' : 'Page'}</span>`
            : `${item.scores.faceSimilarity !== null ? `<span>Face ${item.scores.faceSimilarity}%</span>` : `<span>dHash ${item.scores.dHashSimilarity}%</span>`}<span>Color ${item.scores.colorSimilarity}%</span><span>Light ${item.scores.lightingSimilarity}%</span>`}
        </div>
        <div class="match-actions">
          <button type="button" class="btn-secondary btn-sm" data-compare="${item.id}">Compare</button>
          ${item.isLive && item.url && /^https?:\/\//.test(item.url)
            ? `<a href="${item.url}" target="_blank" rel="noopener noreferrer" class="btn-primary btn-sm">${item.isProfile ? 'Open profile ↗' : 'Open source ↗'}</a>`
            : `<button type="button" class="btn-ghost btn-sm" data-search-this="${item.id}">Use as query</button>`}
        </div>
      </div>
    `;
    card.querySelector('[data-bookmark]').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleBookmarkForId(item.id);
    });
    card.querySelector('[data-compare]').addEventListener('click', () => openCompareModal(item));
    const useBtn = card.querySelector('[data-search-this]');
    if (useBtn) useBtn.addEventListener('click', () => loadQueryFromSrc(item.src, item.title, ''));
    els['results-grid'].appendChild(card);
  }
}

function setCompareViewMode(mode) {
  const isSide = mode === 'side';
  els['cmp-mode-side'].classList.toggle('is-active', isSide);
  els['cmp-mode-overlay'].classList.toggle('is-active', !isSide);
  els['compare-side-view'].hidden = !isSide;
  els['compare-overlay-view'].hidden = isSide;
}

function openCompareModal(item) {
  state.activeCompareItem = item;
  const tier = getConfidenceTier(item.scores.overall);
  setCompareViewMode('side');
  els['overlay-range'].value = '50';
  els['overlay-clip'].style.clipPath = 'inset(0 50% 0 0)';
  els['overlay-divider'].style.left = '50%';

  els['compare-source-domain'].textContent = `${item.category} · ${item.sourceDomain}`;
  els['compare-title'].textContent = item.title;
  els['compare-query-img'].src = state.croppedDataUrl;
  els['compare-match-img'].src = item.src;
  els['overlay-base-img'].src = item.src;
  els['overlay-top-img'].src = state.croppedDataUrl;
  els['compare-match-caption'].textContent = item.captured || 'Reference image';
  els['compare-overall'].textContent = `${item.scores.overall}%`;
  els['compare-tier-pill'].textContent = `${tier.label} similarity`;
  els['compare-tier-pill'].className = `tier-pill ${tier.key}`;
  els['compare-note'].textContent = item.note || 'Computed locally from perceptual hashes, RGB distribution, luminance profile, and structure vectors.';
  els['compare-query-hash'].textContent = state.querySignature?.dHash || '—';
  els['compare-match-hash'].textContent = item.dHash || '—';
  els['compare-hamming'].textContent = `${item.scores.hammingDistance} / 64 bits`;
  els['btn-compare-bookmark'].textContent = state.bookmarks.has(item.id) ? 'Saved ★' : 'Save match';

  const rows = [];
  if (item.scores.faceSimilarity !== null) {
    rows.push(['Neural face match (128-D)', item.scores.faceSimilarity, true]);
  }
  rows.push(['Structural hash (dHash)', item.scores.dHashSimilarity, false]);
  rows.push(['Average hash (aHash)', item.scores.aHashSimilarity, false]);
  rows.push(['Color palette (RGB)', item.scores.colorSimilarity, false]);
  rows.push(['Lighting profile', item.scores.lightingSimilarity, false]);
  rows.push(['Spatial composition', item.scores.compositionSimilarity, false]);

  els['compare-breakdown'].innerHTML = rows
    .map(
      ([label, val, isNeural]) => `
      <div class="breakdown-row">
        <div class="breakdown-row-head">
          <span>${label}</span>
          <span>${val}%</span>
        </div>
        <div class="breakdown-bar ${isNeural ? 'is-neural' : ''}"><div style="width:${val}%"></div></div>
      </div>`
    )
    .join('');

  els['compare-dialog'].showModal();
}

/* Batch Duplicate Scanner
   -------------------------------------------------------------------------- */
async function handleBatchFiles(files) {
  if (!files || files.length < 2) {
    showToast('Select at least 2 photos to compare pairs.');
    return;
  }
  const limited = Array.from(files).filter((f) => isLikelyImageFile(f)).slice(0, 12);
  if (limited.length < 2) {
    showToast('Select at least 2 image files (JPG, PNG, or WebP).');
    return;
  }
  const items = [];
  for (const file of limited) {
    try {
      const { dataUrl } = await readNormalizedImageFile(file, 960);
      items.push({ label: (file.name || '').replace(/\.[^.]+$/, '') || 'Photo', src: dataUrl });
    } catch {
      // skip unreadable image
    }
  }
  if (items.length < 2) {
    showToast('Could not decode at least 2 images. Try JPG, PNG, or WebP.');
    return;
  }
  await runBatchComparison(items);
}

async function runBatchDemo() {
  const items = BUILTIN_ARCHIVE.map((a) => ({ label: a.title, src: a.src }));
  await runBatchComparison(items);
}

async function runBatchComparison(items) {
  if (items.length < 2) return;
  showToast(`Fingerprinting ${items.length} images…`);
  const processed = [];
  for (const item of items) {
    try {
      const img = await loadImage(item.src, { allowAnonymous: false });
      processed.push({ ...item, sig: computeVisualSignature(img) });
    } catch {
      // skip
    }
  }

  const weights = getNormalizedWeights();
  const pairs = [];
  for (let i = 0; i < processed.length; i++) {
    for (let j = i + 1; j < processed.length; j++) {
      const scores = compareSignatures(processed[i].sig, processed[j].sig, weights);
      pairs.push({ a: processed[i], b: processed[j], scores });
    }
  }
  pairs.sort((x, y) => y.scores.overall - x.scores.overall);

  els['batch-results-container'].hidden = false;
  els['batch-summary-heading'].textContent = 'Top similar pairs';
  els['batch-meta-count'].textContent = `${processed.length} photos · ${pairs.length} pairs ranked`;
  els['batch-pairs-grid'].innerHTML = '';

  for (const pair of pairs.slice(0, 8)) {
    const tier = getConfidenceTier(pair.scores.overall);
    const card = document.createElement('div');
    card.className = 'pair-card';
    card.innerHTML = `
      <div class="pair-thumbs">
        <img src="${pair.a.src}" alt="${pair.a.label}" loading="lazy" />
        <img src="${pair.b.src}" alt="${pair.b.label}" loading="lazy" />
      </div>
      <div>
        <div class="pair-score">${pair.scores.overall}%</div>
        <div class="pair-title">${pair.a.label} ↔ ${pair.b.label}</div>
        <div class="mono-meta">dHash ${pair.scores.dHashSimilarity}% · Color ${pair.scores.colorSimilarity}% · <span class="tier-pill ${tier.key}">${tier.label}</span></div>
      </div>
    `;
    els['batch-pairs-grid'].appendChild(card);
  }
}

/* Exports
   -------------------------------------------------------------------------- */
function downloadCroppedImage() {
  if (!state.croppedCanvas) return;
  const link = document.createElement('a');
  const slug = state.sourceLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'sherlock-crop';
  link.download = `${slug}-crop.png`;
  link.href = state.croppedCanvas.toDataURL('image/png');
  link.click();
  showToast('Cropped PNG downloaded.');
}

function exportReportJson() {
  if (!state.querySignature) return;
  const report = {
    tool: 'Sherlock — Visual & Face Similarity Search Studio',
    exportedAt: new Date().toISOString(),
    disclaimer: 'Visual similarity only, not identity verification.',
    query: {
      label: state.sourceLabel,
      dHash: state.querySignature.dHash,
      aHash: state.querySignature.aHash,
      palette: state.querySignature.palette,
      quality: state.querySignature.quality,
      neuralFaceEmbeddingUsed: Boolean(state.queryFaceDescriptor),
    },
    weights: state.settings.weights,
    matches: state.results.map((m) => ({
      id: m.id,
      title: m.title,
      category: m.category,
      sourceDomain: m.sourceDomain,
      dHash: m.dHash,
      saved: state.bookmarks.has(m.id),
      scores: m.scores,
    })),
  };
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sherlock-report-${state.querySignature.dHash}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Forensic JSON report exported.');
}

async function copyCroppedImage() {
  if (!state.croppedCanvas) return;
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    downloadCroppedImage();
    showToast('Clipboard image copy unavailable — downloaded PNG instead.');
    return;
  }
  try {
    const blob = await new Promise((resolve) => state.croppedCanvas.toBlob(resolve, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    showToast('Cropped image copied to clipboard.');
  } catch {
    downloadCroppedImage();
    showToast('Could not copy to clipboard — downloaded PNG instead.');
  }
}

/* Camera capture
   -------------------------------------------------------------------------- */
async function openCameraModal() {
  els['camera-status'].textContent = 'Requesting camera permission…';
  els['btn-capture-photo'].disabled = true;
  els['camera-dialog'].showModal();

  if (!navigator.mediaDevices?.getUserMedia) {
    els['camera-status'].textContent = 'Camera access is not supported in this browser.';
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } },
      audio: false,
    });
    state.cameraStream = stream;
    els['camera-video'].srcObject = stream;
    els['camera-status'].textContent = 'Center your face inside the oval guide.';
    els['btn-capture-photo'].disabled = false;
  } catch {
    els['camera-status'].textContent = 'Camera permission denied or unavailable. Upload a file instead.';
  }
}

function captureCameraFrame() {
  const video = els['camera-video'];
  if (!video.videoWidth || !video.videoHeight) return;
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  els['camera-dialog'].close();
  loadQueryFromSrc(dataUrl, 'Camera capture', '');
}

function stopCameraStream() {
  if (state.cameraStream) {
    state.cameraStream.getTracks().forEach((t) => t.stop());
    state.cameraStream = null;
  }
  if (els['camera-video']) els['camera-video'].srcObject = null;
}

/* History & Archive
   -------------------------------------------------------------------------- */
function renderHistoryList() {
  const list = state.history;
  if (list.length === 0) {
    els['history-list'].innerHTML = '<div class="empty-state">No searches yet. Your recent fingerprints will appear here privately.</div>';
    return;
  }
  els['history-list'].innerHTML = '';
  for (const item of list) {
    const row = document.createElement('div');
    row.className = 'history-item';
    row.innerHTML = `
      <img src="${item.thumb}" alt="${item.label}" />
      <div>
        <div class="history-item-title">${item.label}</div>
        <div class="history-item-meta">${formatRelativeTime(item.timestamp)} · dHash ${item.dHash} · top ${item.topScore}%</div>
      </div>
      <div class="history-item-actions">
        <button type="button" class="btn-secondary btn-sm" data-reopen="${item.id}">Re-run</button>
        <button type="button" class="btn-ghost btn-sm danger-text" data-del="${item.id}" aria-label="Delete entry">×</button>
      </div>
    `;
    row.querySelector('[data-reopen]').addEventListener('click', () => {
      els['history-dialog'].close();
      loadQueryFromSrc(item.thumb, item.label, '');
    });
    row.querySelector('[data-del]').addEventListener('click', () => {
      state.history = deleteHistoryEntry(item.id);
      updateCounters();
      renderHistoryList();
    });
    els['history-list'].appendChild(row);
  }
}

function renderArchiveGrid() {
  els['archive-summary-text'].textContent = `${state.archive.length} images indexed locally`;
  els['archive-grid'].innerHTML = '';
  for (const item of state.archive) {
    const card = document.createElement('div');
    card.className = 'archive-card';
    card.innerHTML = `
      <img src="${item.src}" alt="${item.title}" loading="lazy" />
      <div class="archive-card-meta">
        <div class="archive-card-title">${item.title}</div>
        <div class="archive-card-sub">${item.category} · ${item.isSample ? 'Bundled' : 'Added'}</div>
      </div>
    `;
    els['archive-grid'].appendChild(card);
  }
}

async function handleAddArchiveFiles(files) {
  if (!files || files.length === 0) return;
  let added = 0;
  let failed = 0;
  for (const file of files) {
    if (!isLikelyImageFile(file)) {
      failed += 1;
      continue;
    }
    try {
      const { img, dataUrl } = await readNormalizedImageFile(file, 960);
      const id = `user-${Date.now()}-${added}`;
      const item = {
        id,
        title: (file.name || '').replace(/\.[^.]+$/, '') || 'Custom image',
        sourceDomain: 'your-device.local',
        category: 'Web',
        captured: 'Added locally',
        note: 'User-added image compared strictly inside your browser session.',
        src: dataUrl,
        isSample: false,
      };
      state.archive.unshift(item);
      state.archiveSignatures.set(id, computeVisualSignature(img));
      if (getFaceAIStatus().ready) {
        const res = await extractFaceDescriptor(img);
        state.archiveDescriptors.set(id, res ? res.descriptor : null);
      }
      added += 1;
    } catch {
      failed += 1;
    }
  }
  updateCounters();
  renderArchiveGrid();
  if (added > 0) {
    showToast(`Added ${added} photo${added === 1 ? '' : 's'} to local archive${failed ? ` (${failed} skipped)` : ''}.`);
  } else {
    showToast('Could not add selected file(s). Try JPG, PNG, or WebP.');
  }
}

function updateCounters() {
  els['history-count'].textContent = String(state.history.length);
  els['archive-count'].textContent = String(state.archive.length);
  els['inspector-archive-count'].textContent = String(state.archive.length);
  els['saved-count'].textContent = String(state.bookmarks.size);
}

function showToast(message) {
  els['toast'].textContent = message;
  els['toast'].hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els['toast'].hidden = true;
  }, 2900);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
