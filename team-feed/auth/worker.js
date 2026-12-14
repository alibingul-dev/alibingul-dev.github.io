/* Ajanora — GitHub sign-in broker (Cloudflare Worker, free tier).
   Only swaps GitHub's one-time code for a token and hands the token back to the site in the URL
   fragment (never sent to a server, never logged). Stores nothing: no database, no KV, no logs.
   /submit: a signed-in reader's Connect form (join, update, follow) is opened as an issue for them, so
   GitHub does not open again. The issue keeps the encrypted text unchanged and gets one last line
   VIA:<login>:<hmac>, which intake.py checks with RELAY_KEY. The token is used once and not kept.
   Secrets: GH_CLIENT_ID, GH_CLIENT_SECRET, STATE_KEY, RELAY_KEY (also an Actions secret), REPO_TOKEN
   (fine-grained token, this repo only, Issues: read and write).
   Vars: SITE = https://alibingul-dev.github.io/team-feed/ , REPO = alibingul-dev/alibingul-dev.github.io */
const SCOPE = 'read:user gist';

async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return btoa(String.fromCharCode(...new Uint8Array(s))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]));
}
async function hmacHex(key, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return [...new Uint8Array(s)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function sha256Hex(msg) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(msg));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function cors(env, res) {
  const h = new Headers(res.headers);
  h.set('Access-Control-Allow-Origin', new URL(env.SITE).origin);
  h.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  h.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  h.set('Vary', 'Origin');
  return new Response(res.body, { status: res.status, headers: h });
}
function json(o, status) { return new Response(JSON.stringify(o), { status: status || 200, headers: { 'Content-Type': 'application/json' } }); }
async function submit(req, env) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (req.headers.get('Origin') !== new URL(env.SITE).origin) return json({ error: 'origin' }, 403);
  const tok = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const j = await req.json().catch(() => ({}));
  const body = String(j.body || '').trim(), title = String(j.title || 'Ajanora submission').slice(0, 120);
  if (!tok || !body.startsWith('AR1:') || body.length > 7000 || /\n/.test(body)) return json({ error: 'bad request' }, 400);
  const me = await fetch('https://api.github.com/user', { headers: { 'Authorization': 'Bearer ' + tok, 'User-Agent': 'ajanora-auth', 'Accept': 'application/vnd.github+json' } });
  if (!me.ok) return json({ error: 'sign in again' }, 401);
  const login = String((await me.json()).login || '').toLowerCase();
  if (!/^[a-z0-9-]{1,39}$/.test(login)) return json({ error: 'sign in again' }, 401);
  const sig = await hmacHex(env.RELAY_KEY, login + '|' + await sha256Hex(body));
  const r = await fetch('https://api.github.com/repos/' + env.REPO + '/issues', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + env.REPO_TOKEN, 'User-Agent': 'ajanora-auth', 'Accept': 'application/vnd.github+json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, body: body + '\nVIA:' + login + ':' + sig })
  });
  if (!r.ok) return json({ error: 'could not open the issue' }, 502);
  const iss = await r.json();
  return json({ number: iss.number, url: iss.html_url });
}
function back(env, frag) {
  return Response.redirect(env.SITE + 'index.html?feed#' + frag, 302);
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/login') {
      // page = where to return inside the site (path only, same site)
      const page = (u.searchParams.get('page') || 'index.html').replace(/[^a-zA-Z0-9._?=&\-]/g, '').slice(0, 80);
      const ts = Date.now().toString(36);
      const nonce = crypto.randomUUID().replace(/-/g, '');
      const body = ts + '.' + nonce + '.' + btoa(page).replace(/=/g, '');
      const state = body + '.' + await hmac(env.STATE_KEY, body);
      const gh = new URL('https://github.com/login/oauth/authorize');
      gh.searchParams.set('client_id', env.GH_CLIENT_ID);
      gh.searchParams.set('scope', SCOPE);
      gh.searchParams.set('state', state);
      gh.searchParams.set('allow_signup', 'true');
      return Response.redirect(gh.toString(), 302);
    }
    if (u.pathname === '/submit') return cors(env, await submit(req, env));
    if (u.pathname === '/callback') {
      const code = u.searchParams.get('code'), state = u.searchParams.get('state') || '';
      const parts = state.split('.');
      if (!code || parts.length !== 4) return back(env, 'ghauth=error');
      const body = parts.slice(0, 3).join('.');
      if (await hmac(env.STATE_KEY, body) !== parts[3]) return back(env, 'ghauth=error');
      if (Date.now() - parseInt(parts[0], 36) > 10 * 60 * 1000) return back(env, 'ghauth=expired');
      const r = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'ajanora-auth' },
        body: JSON.stringify({ client_id: env.GH_CLIENT_ID, client_secret: env.GH_CLIENT_SECRET, code })
      });
      const j = await r.json().catch(() => ({}));
      if (!j.access_token) return back(env, 'ghauth=error');
      let page = 'index.html';
      try { page = atob(parts[2]) || page; } catch (e) {}
      const sep = page.indexOf('?') >= 0 ? '&' : '?';
      return Response.redirect(env.SITE + page + sep + 'feed#ghtoken=' + encodeURIComponent(j.access_token), 302);
    }
    return new Response('Ajanora sign-in', { status: 404 });
  }
};
