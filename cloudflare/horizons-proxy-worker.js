/**
 * Cloudflare Worker for Space Tracker (space.slothworks.studio)
 *
 * - Serves /api/horizons as a cached CORS proxy to NASA JPL Horizons API.
 * - Static frontend assets are served directly via Cloudflare Workers Static Assets
 *   (free tier, unlimited static requests); non-/api/horizons requests fall back to ASSETS.
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname !== '/api/horizons') {
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return new Response('Not found', { status: 404 });
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const command = url.searchParams.get('command');
    const date = url.searchParams.get('date') || new Date().toISOString().slice(0, 10);

    if (!command || !/^[A-Za-z0-9._\-/ ]{1,32}$/.test(command)) {
      return jsonResponse({ error: 'Invalid or missing command parameter' }, 400);
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
      return jsonResponse({ error: 'Invalid date parameter (expected YYYY-MM-DD)' }, 400);
    }

    const nextDate = new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);
    const params = new URLSearchParams({
      format: 'json',
      COMMAND: `'${command}'`,
      OBJ_DATA: 'NO',
      MAKE_EPHEM: 'YES',
      EPHEM_TYPE: 'ELEMENTS',
      CENTER: "'500@10'",
      START_TIME: `'${date}'`,
      STOP_TIME: `'${nextDate}'`,
      STEP_SIZE: "'1d'",
      OUT_UNITS: "'AU-D'",
    });

    try {
      const upstream = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${params.toString()}`, {
        cf: { cacheTtl: 3600, cacheEverything: true },
      });

      const text = await upstream.text();
      return new Response(text, {
        status: upstream.status,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...CORS_HEADERS,
          'Cache-Control': 'public, max-age=3600',
        },
      });
    } catch (err) {
      return jsonResponse({ error: `Upstream Horizons request failed: ${err.message}` }, 502);
    }
  },
};
