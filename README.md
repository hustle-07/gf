# Sherlock — Visual & Face Similarity Search Studio

An original, privacy-first web app inspired by the public feature flow of **Sherlock - AI Face Search** on Google Play.

No account, subscription, or backend server is required: all image framing, perceptual hashing, quality diagnostics, archive matching, and search history stay inside your browser.

## Features

- **Multiple input modes**: drag-and-drop file upload, clipboard image paste (`Ctrl+V` / `Cmd+V`), live webcam capture (`getUserMedia`), direct image URL loader, and 3 bundled editorial demo photos.
- **Interactive face & subject cropper**: pointer drag-to-move, 8-handle resize, aspect ratio presets (`1:1 Face`, `4:5 Portrait`, `Free`), 90° rotation, keyboard arrow nudging, oval face guide, and auto-framing (uses the browser `FaceDetector` API when available, with a warm skin-tone heuristic fallback).
- **Real on-device image quality & visual fingerprinting**:
  - Live sharpness, exposure, and dominant color palette preview
  - 64-bit `dHash` (difference hash) and `aHash` (average hash)
  - 64-bin RGB color histogram & 16-bin luminance histogram comparison
  - Normalized 16×16 spatial composition cosine similarity
- **Ranked matches & side-by-side comparison**: filter by category, sort by similarity metric, inspect exact Hamming distance and `dHash` fingerprints, and re-run searches from any reference image.
- **Local Reference Archive**: add your own photos in memory to compare against them locally.
- **Public Web Reverse-Image Handoff**: copy or download your cropped PNG and open Google Lens, Bing Visual Search, Yandex Images, or TinEye (direct URL passing when loaded via an `http(s)` image URL).
- **On-device Search History**: saved strictly in `localStorage` with re-run, delete, and clear-all controls.

## Responsible Use

Visual similarity is **not** identity verification. Matches reflect pixel-level tone, color, and structure similarity only and may include look-alikes or unrelated images. Do not use this tool to harass, stalk, impersonate, or make decisions regarding employment, housing, credit, education, or legal matters.

## Run Locally

Because the app uses native ES modules, serve it from any static HTTP server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser. Zero build step or `npm install` is required.
