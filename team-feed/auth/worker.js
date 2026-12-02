/* Ajanora — GitHub sign-in broker (Cloudflare Worker, free tier).
   Only swaps GitHub's one-time code for a token and hands the token back to the site in the URL
   fragment (never sent to a server, never logged). Stores nothing: no database, no KV, no logs.
   Secrets (wrangler secret put): GH_CLIENT_ID, GH_CLIENT_SECRET, STATE_KEY (any long random string).
   Var: SITE = https://alibingul-dev.github.io/team-feed/ */
const SCOPE = 'read:user gist';

async function hmac(key, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return btoa(String.fromCharCode(...new Uint8Array(s))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' }[c]));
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
