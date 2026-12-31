// Optional Cloudflare Worker: passes food lookups to the Claude API and keeps the API key off the phone.
// Secrets: ANTHROPIC_API_KEY, APP_CODE. Variables (wrangler.toml): ALLOWED_ORIGIN, MODEL.
const same = async (a, b) => {
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((d, v, i) => d | (v ^ y[i]), 0) === 0;
};

export default {
  async fetch(req, env) {
    const cors = { 'access-control-allow-origin': env.ALLOWED_ORIGIN, 'access-control-allow-headers': 'content-type, x-app-code', 'access-control-allow-methods': 'POST', vary: 'origin' };
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return reply(405, { error: 'POST only' });
    if (!env.APP_CODE || !(await same(req.headers.get('x-app-code') || '', env.APP_CODE))) return reply(401, { error: 'Wrong access code' });
    const raw = await req.text();
    if (raw.length > 6_000_000) return reply(413, { error: 'Too large' });
    let body;
    try { body = JSON.parse(raw) } catch { return reply(400, { error: 'Bad request' }) }
    const { prompt, image } = body || {};
    if (typeof prompt !== 'string' || !prompt || prompt.length > 40_000 || (image !== undefined && typeof image !== 'string')) return reply(400, { error: 'Bad request' });
    const content = [{ type: 'text', text: prompt }];
    if (image) content.unshift({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } });
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: env.MODEL, max_tokens: 4096, messages: [{ role: 'user', content }] })
    });
    if (!r.ok) { console.error(r.status, await r.text()); return reply(r.status === 429 ? 429 : 502, { error: 'Lookup failed' }) }
    const out = await r.json();
    return reply(200, { text: (out.content || []).filter(b => b.type === 'text').map(b => b.text).join('') });
  }
};
