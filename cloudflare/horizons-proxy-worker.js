/**
 * Cloudflare Worker CORS Proxy for NASA JPL Horizons API
 * Ready to attach to slothworks.studio/api/horizons once Cloudflare is connected.
 *
 * Route: https://slothworks.studio/api/horizons?command=-170&date=2026-12-05
 */

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const command = url.searchParams.get('command');
    const date = url.searchParams.get('date') || new Date().toISOString().slice(0, 10);

    if (!command || !/^[A-Za-z0-9._\-/ ]{1,32}$/.test(command)) {
      return new Response(JSON.stringify({ error: 'Invalid or missing command parameter' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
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

    const upstream = await fetch(`https://ssd.jpl.nasa.gov/api/horizons.api?${params.toString()}`, {
      cf: { cacheTtl: 3600, cacheEverything: true },
    });

    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  },
};
