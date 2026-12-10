const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_URL;

exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
  if (!APPS_SCRIPT_URL) return reply(500, { error: 'Server configuration missing: APPS_SCRIPT_URL.' }, headers);
  try {
    let payload = {};
    if (event.httpMethod === 'POST') payload = JSON.parse(event.body || '{}');
    else payload = event.queryStringParameters || {};
    const action = payload.action || 'state';
    if (action === 'command') {
      const type = payload.type;
      if (!['HOME_WATER_REQUEST', 'HOME_REQUEST_CANCELLED'].includes(type)) return reply(400, { error: 'Unsupported home command.' }, headers);
      if (type === 'HOME_WATER_REQUEST') {
        const t = Number(payload.payload?.requestedTemp), v = Number(payload.payload?.requestedVolume);
        if (!Number.isFinite(t) || t < 25 || t > 50 || !Number.isFinite(v) || v < 5 || v > 80) return reply(400, { error: 'Temperature must be 25–50°C and volume 5–80L.' }, headers);
      }
    }
    let upstream;
    if (event.httpMethod === 'GET') {
      const url = new URL(APPS_SCRIPT_URL);
      Object.entries({ ...payload, action }).forEach(([k, v]) => url.searchParams.set(k, String(v)));
      upstream = await fetch(url.toString(), { method: 'GET', redirect: 'follow', cache: 'no-store' });
    } else {
      upstream = await fetch(APPS_SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, action })
      });
    }
    const text = await upstream.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { error: 'Apps Script returned a non-JSON response.', detail: text.slice(0, 300) }; }
    return reply(upstream.ok && !data.error ? 200 : 502, data, headers);
  } catch (error) {
    return reply(500, { error: error.message || 'Synchronization failed.' }, headers);
  }
};
function reply(statusCode, data, headers) { return { statusCode, headers, body: JSON.stringify(data) }; }
