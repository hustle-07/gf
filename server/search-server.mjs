/**
 * Sherlock Live Web Visual Search Proxy (Zero-dependency Node 20+ server)
 *
 * Keeps paid reverse-image search API keys off the client browser.
 * Supports two authorized public visual-search providers via environment variables:
 *   1. GOOGLE_VISION_API_KEY  -> Google Cloud Vision WEB_DETECTION (accepts base64 or URL)
 *   2. SERPAPI_KEY            -> SerpApi Google Lens API (requires public imageUrl)
 *
 * Usage:
 *   GOOGLE_VISION_API_KEY=your_key node server/search-server.mjs
 *   # or:
 *   SERPAPI_KEY=your_key node server/search-server.mjs
 */

import http from 'node:http';
import { normalizeLiveMatches } from '../js/social-parser.js';

const PORT = Number(process.env.PORT || 8787);
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '*';
const MAX_BODY_BYTES = 8 * 1024 * 1024; // 8 MiB guard

export function getConfiguredProviders() {
  return {
    google_vision: Boolean(process.env.GOOGLE_VISION_API_KEY),
    serpapi: Boolean(process.env.SERPAPI_KEY),
  };
}

export async function runAuthorizedVisualSearch({ imageBase64, imageUrl }) {
  const visionKey = process.env.GOOGLE_VISION_API_KEY;
  const serpKey = process.env.SERPAPI_KEY;

  if (visionKey) {
    const cleanBase64 = typeof imageBase64 === 'string'
      ? imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
      : '';
    const imagePayload = cleanBase64
      ? { content: cleanBase64 }
      : imageUrl
        ? { source: { imageUri: imageUrl } }
        : null;

    if (!imagePayload) {
      return { status: 400, body: { error: 'Provide imageBase64 or a valid http(s) imageUrl.' } };
    }

    const endpoint = `https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(visionKey)}`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            image: imagePayload,
            features: [{ type: 'WEB_DETECTION', maxResults: 25 }],
          },
        ],
      }),
    });

    if (!resp.ok) {
      return { status: 502, body: { error: `Google Vision returned HTTP ${resp.status}.` } };
    }

    const data = await resp.json();
    const web = data?.responses?.[0]?.webDetection || {};
    const rawMatches = [];

    for (const page of web.pagesWithMatchingImages || []) {
      const thumb = page.fullMatchingImages?.[0]?.url || page.partialMatchingImages?.[0]?.url || '';
      const isFull = (page.fullMatchingImages || []).length > 0;
      rawMatches.push({
        url: page.url,
        title: page.pageTitle || '',
        thumbnail: thumb,
        matchType: isFull ? 'Full matching image' : 'Partial matching image',
        provider: 'Google Vision',
        score: isFull ? 94 : 76,
      });
    }

    for (const sim of web.visuallySimilarImages || []) {
      rawMatches.push({
        url: sim.url,
        title: 'Visually similar image',
        thumbnail: sim.url,
        matchType: 'Visually similar',
        provider: 'Google Vision',
        score: 62,
      });
    }

    return {
      status: 200,
      body: {
        provider: 'google_vision',
        bestGuessLabels: (web.bestGuessLabels || []).map((l) => l.label).filter(Boolean),
        matches: normalizeLiveMatches(rawMatches),
      },
    };
  }

  if (serpKey) {
    if (!imageUrl || !/^https?:\/\//i.test(imageUrl)) {
      return {
        status: 400,
        body: { error: 'SerpApi Google Lens requires a public http(s) imageUrl. Set GOOGLE_VISION_API_KEY for direct photo uploads.' },
      };
    }

    const url = new URL('https://serpapi.com/search.json');
    url.searchParams.set('engine', 'google_lens');
    url.searchParams.set('url', imageUrl);
    url.searchParams.set('api_key', serpKey);

    const resp = await fetch(url);
    if (!resp.ok) {
      return { status: 502, body: { error: `SerpApi returned HTTP ${resp.status}.` } };
    }

    const data = await resp.json();
    const rawMatches = (data.visual_matches || []).slice(0, 25).map((item, idx) => ({
      url: item.link,
      title: item.title || item.source || '',
      thumbnail: item.thumbnail || '',
      matchType: item.source || 'Google Lens match',
      provider: 'SerpApi Lens',
      score: Math.max(45, 95 - idx * 2),
    }));

    return {
      status: 200,
      body: {
        provider: 'serpapi',
        bestGuessLabels: [],
        matches: normalizeLiveMatches(rawMatches),
      },
    };
  }

  return {
    status: 503,
    body: {
      error: 'No live search API key configured on this proxy. Set GOOGLE_VISION_API_KEY or SERPAPI_KEY and restart the server.',
      providers: getConfiguredProviders(),
    },
  };
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

export function createSearchServer() {
  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      sendJson(res, 204, {});
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    if (req.method === 'GET' && reqUrl.pathname === '/api/health') {
      const providers = getConfiguredProviders();
      sendJson(res, 200, {
        ok: true,
        configured: providers.google_vision || providers.serpapi,
        providers,
      });
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/search') {
      try {
        const body = await readJsonBody(req);
        const result = await runAuthorizedVisualSearch({
          imageBase64: body.imageBase64,
          imageUrl: body.imageUrl,
        });
        sendJson(res, result.status, result.body);
      } catch (err) {
        if (err.message === 'PAYLOAD_TOO_LARGE') {
          sendJson(res, 413, { error: 'Image payload exceeds 8 MiB limit.' });
        } else if (err.message === 'INVALID_JSON') {
          sendJson(res, 400, { error: 'Invalid JSON request body.' });
        } else {
          sendJson(res, 500, { error: 'Unexpected proxy error.' });
        }
      }
      return;
    }

    sendJson(res, 404, { error: 'Not found.' });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = createSearchServer();
  server.listen(PORT, '127.0.0.1', () => {
    const p = getConfiguredProviders();
    console.log(`Sherlock live search proxy listening on http://127.0.0.1:${PORT}`);
    console.log(`Providers configured: google_vision=${p.google_vision}, serpapi=${p.serpapi}`);
  });
}
