import { getConfiguredProviders, runAuthorizedVisualSearch } from '../../server/search-server.mjs';

export default async function handler(req) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers });
  }

  if (req.method === 'GET') {
    const providers = getConfiguredProviders();
    return new Response(
      JSON.stringify({ ok: true, configured: providers.google_vision || providers.serpapi, providers }),
      { status: 200, headers }
    );
  }

  if (req.method === 'POST') {
    try {
      const body = await req.json();
      const result = await runAuthorizedVisualSearch({
        imageBase64: body.imageBase64,
        imageUrl: body.imageUrl,
      });
      return new Response(JSON.stringify(result.body), { status: result.status, headers });
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid JSON request body.' }), { status: 400, headers });
    }
  }

  return new Response(JSON.stringify({ error: 'Method not allowed.' }), { status: 405, headers });
}

export const config = { path: '/api/search' };
