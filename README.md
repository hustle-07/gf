# Sherlock — Visual & Face Similarity Search Studio (v2)

An original, privacy-first web app and installable PWA inspired by the public feature flow of **Sherlock - AI Face Search** on Google Play.

> **Research Note (Open Source & APK Verification)**
> - `com.popyakter.sherlock` is closed-source and has **no official repository on GitHub**.
> - The uploaded file `sherlock-sahnd-hamzani.apk` (SHA-256 `7072b5a559631e94612ebd18e7aabe0ea0e19161d15ea38c528606c6c271cf23`) was statically inspected with **REA** (`rea inspect-apk-signature`, Evidence ID `ev_f14f494b838cef942ee6bd7aabdf4ea0d097b3e0d2b1900abced6432935b385f`) and is actually the **Aptoide Games installer APK** (`cm.aptoide.pt`), with zero references to Sherlock inside.

## Features

- **Multiple input modes**: drag-and-drop upload, clipboard paste (`Ctrl+V` / `Cmd+V`), live webcam capture (`getUserMedia`), direct image URL loader, and 3 bundled editorial demo photos.
- **Batch Duplicate Scanner**: upload 2–12 images (or run on the bundled demo archive) to compute pairwise similarity scores and spot near-duplicates inside your set.
- **Interactive face & subject cropper**: drag-to-move, 8-handle resize, aspect ratio presets (`1:1 Face`, `4:5 Portrait`, `Free`), 90° rotation, keyboard arrow nudging, oval face guide, and auto-framing (`FaceDetector` API with YCbCr tone-guided fallback).
- **Optional Neural Face AI (MIT `@vladmandic/face-api`)**: opt in to load open-source TensorFlow.js face detection, 68-point facial landmark overlays, multi-face selection chips, and 128-D face recognition embeddings directly in your browser.
- **Real on-device perceptual matching**:
  - 64-bit `dHash` & `aHash` fingerprints + exact Hamming distance
  - 64-bin RGB color histogram & 16-bin luminance histogram comparison
  - Normalized 16×16 spatial composition cosine similarity
  - Live ranking weight sliders (`Structure`, `Color`, `Lighting`, `Composition`)
- **Comparison & reporting**:
  - **Side-by-side** and **Split-curtain Overlay Slider** comparison modal
  - Confidence tier badges (`Strong`, `Moderate`, `Low`) & match **Bookmarks** (`Saved` tab)
  - **Export JSON** forensic report and **Print / Save PDF** print stylesheet
- **Privacy & UX**:
  - **Archival Light** / **Optical Dark** theme switcher
  - **Incognito mode** toggle to pause `localStorage` search history
  - **PWA ready** (`manifest.json`, `sw.js`, `icons/icon.svg`)
- **Public Web Reverse-Image Handoff**: copy or download your cropped PNG and open Google Lens, Bing Visual Search, Yandex Images, or TinEye directly.

## Run Locally & Test

No build step or `npm install` is required:

```bash
# Run unit tests (Node 20+)
node --test tests/similarity.test.mjs

# Start local static server
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

## Live Web & Instagram Profile Search (Optional Backend Proxy)

Commercial apps like Sherlock find public Instagram profiles from a face using a **paid server-side visual search API** (browsers cannot scrape Google Lens or Instagram directly due to CORS, bot protection, and secret key security).

This repo includes a zero-dependency Node proxy ([`server/search-server.mjs`](server/search-server.mjs)) and a matching Netlify Function ([`netlify/functions/search.mjs`](netlify/functions/search.mjs)) that call authorized public APIs, classify returned URLs into **`Instagram`**, **`Social`**, **`News & Blogs`**, **`Image Platforms`**, and **`Web`**, and extract `@handle` profile links:

```bash
# Option A: Google Cloud Vision WEB_DETECTION (supports direct photo uploads & URLs)
GOOGLE_VISION_API_KEY=your_key node server/search-server.mjs

# Option B: SerpApi Google Lens (supports public image URLs)
SERPAPI_KEY=your_key node server/search-server.mjs
```

Then open **Settings → Live Web Search API** in the app, paste `http://127.0.0.1:8787/api/search` (or `/api/search` on Netlify), click **Test**, and run **Run Live Web Search** from the Matches view.

## Responsible Use

Visual similarity is **not** identity verification. Matches reflect pixel-level tone, color, and structure similarity (or optional face embeddings) only and may include look-alikes or unrelated images. Do not use this tool to harass, stalk, impersonate, or make decisions regarding employment, housing, credit, education, or legal matters.
