/**
 * Sherlock — Visual & Face Similarity Lookup Application
 * Ties together upload/camera/URL intake, interactive face cropping,
 * client-side perceptual hashing, ranked archive comparison, public web
 * reverse-image-search handoff, and private on-device history.
 */

import {
  loadImage,
  computeVisualSignature,
  compareSignatures,
  detectFaceRegion,
  renderCroppedCanvas,
} from './similarity.js';
import { SAMPLE_QUERIES, BUILTIN_ARCHIVE, WEB_SEARCH_ENGINES } from './samples.js';
import {
  loadHistory,
  saveHistoryEntry,
  deleteHistoryEntry,
  clearAllHistory,
  formatRelativeTime,
} from './storage.js';
import { FaceCropper } from './cropper.js';

const state = {
  view: 'upload', // 'upload' | 'crop' | 'scanning' | 'results'
  sourceImg: null,
  sourceLabel: 'Uploaded photo',
  sourceUrl: '', // set only when loaded from an external http(s) URL
  croppedCanvas: null,
  croppedDataUrl: '',
  querySignature: null,
  archive: [...BUILTIN_ARCHIVE],
  archiveSignatures: new Map(),
  results: [],
  activeCategory: 'All',
  sortBy: 'overall',
  activeCompareItem: null,
  cameraStream: null,
  history: loadHistory(),
};

const els = {};

function cacheElements() {
  const ids = [
    'brand-home', 'nav-step-upload', 'nav-step-crop', 'nav-step-results',
    'btn-open-archive', 'btn-open-history', 'archive-count', 'history-count',
    'view-upload', 'view-crop', 'view-scanning', 'view-results',
    'dropzone', 'file-input', 'btn-choose-file', 'btn-open-camera',
    'url-form', 'image-url-input', 'btn-load-url', 'url-feedback', 'sample-queries',
    'btn-change-photo', 'cropper-stage', 'cropper-canvas', 'crop-box',
    'aspect-1-1', 'aspect-4-5', 'aspect-free', 'btn-auto-frame', 'btn-zoom-in', 'btn-zoom-out', 'btn-rotate',
    'detect-method-badge', 'crop-preview-canvas', 'metric-dimensions', 'metric-quality',
    'metric-sharpness', 'metric-brightness', 'crop-palette', 'quality-notes',
    'btn-run-search', 'inspector-archive-count',
    'scan-thumb', 'scan-stage-label', 'scan-heading', 'scan-progressbar', 'scan-progress-fill', 'scan-checklist',
    'result-query-thumb', 'result-dhash', 'results-meta-line',
    'btn-adjust-crop', 'btn-download-crop', 'btn-new-search',
    'btn-copy-crop', 'handoff-note', 'web-engines-grid',
    'category-filters', 'sort-select', 'results-grid',
    'camera-dialog', 'camera-video', 'camera-status', 'btn-capture-photo',
    'compare-dialog', 'compare-source-domain', 'compare-title', 'compare-query-img',
    'compare-match-img', 'compare-match-caption', 'compare-overall', 'compare-breakdown',
    'compare-note', 'compare-query-hash', 'compare-match-hash', 'compare-hamming', 'btn-use-match-as-query',
    'history-dialog', 'history-list', 'btn-clear-history',
    'archive-dialog', 'archive-file-input', 'btn-add-archive', 'archive-summary-text', 'archive-grid',
    'toast',
  ];
  for (const id of ids) {
    els[id] = document.getElementById(id);
  }
}

let cropper = null;
let previewRaf = null;
let toastTimer = null;

function init() {
  cacheElements();

  cropper = new FaceCropper(
    els['cropper-stage'],
    els['cropper-canvas'],
    els['crop-box'],
    () => schedulePreviewUpdate()
  );

  renderSamples();
  renderArchiveGrid();
  updateCounters();
  bindEvents();
  showView('upload');

  // Warm up archive signatures in the background for crisp instant scans
  if ('requestIdleCallback' in window) {
    requestIdleCallback(() => precomputeArchiveSignatures());
  } else {
    setTimeout(() => precomputeArchiveSignatures(), 350);
  }
}

function bindEvents() {
  // Brand & step navigation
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

  // Upload interactions
  els['btn-choose-file'].addEventListener('click', (e) => {
    e.stopPropagation();
    els['file-input'].click();
  });
  els['btn-open-camera'].addEventListener('click', (e) => {
    e.stopPropagation();
    openCameraModal();
  });
  els['dropzone'].addEventListener('click', (e) => {
    if (e.target === els['dropzone'] || !e.target.closest('button')) {
      els['file-input'].click();
    }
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
    if (file && file.type.startsWith('image/')) {
      handleFileSelection(file);
    } else {
      showToast('Please drop an image file (JPG, PNG, or WebP).');
    }
  });
  els['file-input'].addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleFileSelection(file);
    e.target.value = '';
  });

  // Clipboard image paste anywhere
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

  // URL form
  els['url-form'].addEventListener('submit', (e) => {
    e.preventDefault();
    handleUrlSubmit();
  });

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
  els['btn-rotate'].addEventListener('click', () => cropper.rotate(90));
  els['btn-run-search'].addEventListener('click', () => runVisualSearch());

  // Results controls
  els['btn-adjust-crop'].addEventListener('click', () => showView('crop'));
  els['btn-new-search'].addEventListener('click', () => showView('upload'));
  els['btn-download-crop'].addEventListener('click', () => downloadCroppedImage());
  els['btn-copy-crop'].addEventListener('click', () => copyCroppedImage());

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

  // Archive
  els['btn-open-archive'].addEventListener('click', () => {
    renderArchiveGrid();
    els['archive-dialog'].showModal();
  });
  els['btn-add-archive'].addEventListener('click', () => els['archive-file-input'].click());
  els['archive-file-input'].addEventListener('change', (e) => handleAddArchiveFiles(e.target.files));

  // Compare modal action
  els['btn-use-match-as-query'].addEventListener('click', () => {
    if (!state.activeCompareItem) return;
    const item = state.activeCompareItem;
    els['compare-dialog'].close();
    loadQueryFromSrc(item.src, item.title, '');
  });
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

async function handleFileSelection(file, overrideLabel = null) {
  const reader = new FileReader();
  reader.onload = async (ev) => {
    const label = overrideLabel || file.name.replace(/\.[^.]+$/, '') || 'Uploaded photo';
    await loadQueryFromSrc(ev.target.result, label, '');
  };
  reader.onerror = () => showToast('Could not read the selected image file.');
  reader.readAsDataURL(file);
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
    // CORS prevented canvas analysis, so offer direct external web search handoff cleanly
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

  // Reset aspect button to 1:1 Face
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
  const region = await detectFaceRegion(state.sourceImg);
  cropper.setCrop({ x: region.x, y: region.y, w: region.w, h: region.h });
  cropper.setAspect(cropper.aspect);
  els['detect-method-badge'].textContent = region.method;
  schedulePreviewUpdate();
  if (!silent) showToast(`Framed using ${region.method}.`);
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
  const cropW = Math.round(crop.w * nw);
  const cropH = Math.round(crop.h * nh);

  const sig = computeVisualSignature(canvas);
  els['metric-dimensions'].textContent = `${cropW}×${cropH}px`;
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
  for (const item of state.archive) {
    if (state.archiveSignatures.has(item.id)) continue;
    try {
      const img = await loadImage(item.src, { allowAnonymous: false });
      const sig = computeVisualSignature(img);
      state.archiveSignatures.set(item.id, sig);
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

  // Move to scanning view
  els['scan-thumb'].src = state.croppedDataUrl;
  showView('scanning');

  const steps = [
    { label: 'Step 1 of 4 · Normalizing image', heading: 'Preparing cropped frame…', pct: 25, phase: 0 },
    { label: 'Step 2 of 4 · Perceptual hashing', heading: 'Computing dHash & aHash…', pct: 55, phase: 1 },
    { label: 'Step 3 of 4 · Feature profiling', heading: 'Extracting color & structure…', pct: 80, phase: 2 },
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
  await sleep(240);

  setScanStep(steps[1]);
  const querySig = computeVisualSignature(fullCropCanvas);
  state.querySignature = querySig;
  await sleep(280);

  setScanStep(steps[2]);
  await precomputeArchiveSignatures();
  await sleep(280);

  setScanStep(steps[3]);
  const ranked = [];
  for (const item of state.archive) {
    const targetSig = state.archiveSignatures.get(item.id);
    if (!targetSig) continue;
    const scores = compareSignatures(querySig, targetSig);
    ranked.push({
      ...item,
      scores,
      dHash: targetSig.dHash,
    });
  }
  ranked.sort((a, b) => b.scores.overall - a.scores.overall);
  state.results = ranked;
  await sleep(240);

  // Save private on-device history entry
  const entry = {
    id: `scan-${Date.now()}`,
    label: state.sourceLabel,
    dHash: querySig.dHash,
    timestamp: Date.now(),
    matchCount: ranked.length,
    topScore: ranked[0]?.scores.overall ?? 0,
    thumb: historyThumbUrl,
  };
  state.history = saveHistoryEntry(entry);
  updateCounters();

  // Populate results view
  els['result-query-thumb'].src = state.croppedDataUrl;
  els['result-dhash'].textContent = querySig.dHash;
  els['results-meta-line'].textContent = `Scored against ${ranked.length} reference images · Top visual match ${ranked[0]?.scores.overall ?? 0}%`;

  renderWebEngines();
  resetFilterTabs();
  renderResultsGrid();
  showView('results');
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
    ? 'Direct links below pass your image URL straight to each public reverse-image engine.'
    : 'Because browsers block cross-origin scraping, copy or download your cropped photo, then drop it into a public reverse-image engine below.';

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

function renderResultsGrid() {
  const filtered = state.results.filter(
    (item) => state.activeCategory === 'All' || item.category === state.activeCategory
  );

  filtered.sort((a, b) => (b.scores[state.sortBy] || 0) - (a.scores[state.sortBy] || 0));

  els['results-grid'].innerHTML = '';
  if (filtered.length === 0) {
    els['results-grid'].innerHTML = `<div class="empty-state">No reference images in the <strong>${state.activeCategory}</strong> category. Try switching back to <strong>All</strong>.</div>`;
    return;
  }

  for (const item of filtered) {
    const pct = item.scores.overall;
    const toneClass = pct >= 70 ? '' : pct >= 48 ? 'is-mid' : 'is-low';
    const card = document.createElement('article');
    card.className = 'match-card';
    card.innerHTML = `
      <div class="match-media">
        <img src="${item.src}" alt="${item.title}" loading="lazy" />
        <span class="match-category-tag">${item.category}</span>
        <span class="match-score-tag">${pct}% match</span>
      </div>
      <div class="match-body">
        <div class="match-domain">${item.sourceDomain}</div>
        <h3 class="match-title">${item.title}</h3>
        <div class="match-meter" aria-hidden="true">
          <div class="match-meter-fill ${toneClass}" style="width:${pct}%"></div>
        </div>
        <div class="match-subscores">
          <span>dHash ${item.scores.dHashSimilarity}%</span>
          <span>Color ${item.scores.colorSimilarity}%</span>
          <span>Light ${item.scores.lightingSimilarity}%</span>
        </div>
        <div class="match-actions">
          <button type="button" class="btn-secondary btn-sm" data-compare="${item.id}">Compare</button>
          <button type="button" class="btn-ghost btn-sm" data-search-this="${item.id}">Use as query</button>
        </div>
      </div>
    `;
    card.querySelector('[data-compare]').addEventListener('click', () => openCompareModal(item));
    card.querySelector('[data-search-this]').addEventListener('click', () => loadQueryFromSrc(item.src, item.title, ''));
    els['results-grid'].appendChild(card);
  }
}

function openCompareModal(item) {
  state.activeCompareItem = item;
  els['compare-source-domain'].textContent = `${item.category} · ${item.sourceDomain}`;
  els['compare-title'].textContent = item.title;
  els['compare-query-img'].src = state.croppedDataUrl;
  els['compare-match-img'].src = item.src;
  els['compare-match-caption'].textContent = item.captured || 'Reference image';
  els['compare-overall'].textContent = `${item.scores.overall}%`;
  els['compare-note'].textContent = item.note || 'Computed locally from perceptual hashes, RGB distribution, luminance profile, and structure vectors.';
  els['compare-query-hash'].textContent = state.querySignature?.dHash || '—';
  els['compare-match-hash'].textContent = item.dHash || '—';
  els['compare-hamming'].textContent = `${item.scores.hammingDistance} / 64 bits`;

  const rows = [
    ['Structural hash (dHash)', item.scores.dHashSimilarity],
    ['Average hash (aHash)', item.scores.aHashSimilarity],
    ['Color palette (RGB)', item.scores.colorSimilarity],
    ['Lighting profile', item.scores.lightingSimilarity],
    ['Spatial composition', item.scores.compositionSimilarity],
  ];
  els['compare-breakdown'].innerHTML = rows
    .map(
      ([label, val]) => `
      <div class="breakdown-row">
        <div class="breakdown-row-head">
          <span>${label}</span>
          <span>${val}%</span>
        </div>
        <div class="breakdown-bar"><div style="width:${val}%"></div></div>
      </div>`
    )
    .join('');

  els['compare-dialog'].showModal();
}

function downloadCroppedImage() {
  if (!state.croppedCanvas) return;
  const link = document.createElement('a');
  const slug = state.sourceLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'sherlock-crop';
  link.download = `${slug}-crop.png`;
  link.href = state.croppedCanvas.toDataURL('image/png');
  link.click();
  showToast('Cropped PNG downloaded.');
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
  // Mirror to match live preview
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

/* On-device History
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

/* Local Reference Archive
   -------------------------------------------------------------------------- */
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
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    const dataUrl = await new Promise((resolve) => {
      const r = new FileReader();
      r.onload = (ev) => resolve(ev.target.result);
      r.onerror = () => resolve(null);
      r.readAsDataURL(file);
    });
    if (!dataUrl) continue;
    const id = `user-${Date.now()}-${added}`;
    const item = {
      id,
      title: file.name.replace(/\.[^.]+$/, '') || 'Custom image',
      sourceDomain: 'your-device.local',
      category: 'Web',
      captured: 'Added locally',
      note: 'User-added image compared strictly inside your browser session.',
      src: dataUrl,
      isSample: false,
    };
    state.archive.unshift(item);
    try {
      const img = await loadImage(dataUrl, { allowAnonymous: false });
      state.archiveSignatures.set(id, computeVisualSignature(img));
    } catch {
      // ignore
    }
    added += 1;
  }
  els['archive-file-input'].value = '';
  updateCounters();
  renderArchiveGrid();
  if (added > 0) {
    showToast(`Added ${added} photo${added === 1 ? '' : 's'} to local archive.`);
  }
}

function updateCounters() {
  els['history-count'].textContent = String(state.history.length);
  els['archive-count'].textContent = String(state.archive.length);
  els['inspector-archive-count'].textContent = String(state.archive.length);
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
