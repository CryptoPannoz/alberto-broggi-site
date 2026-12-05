// Questionari privati per i clienti: bebroggi.it/<cliente>/ (es. /stellaimmobiliare/).
// La pagina è statica e pubblica: le domande e le risposte stanno qui, dietro una password.
//
// KV (binding Q):
//   form:<slug>            le domande (JSON caricato a mano da un file fuori da git)
//   answers:<slug>         lo stato attuale delle risposte
//   log:<slug>:<iso>:<rnd> ogni salvataggio: chi, quando, quali campi (con i valori)
//   fail:<slug>:<ip>       tentativi di password sbagliati nell'ultima ora
// Segreti (wrangler secret put, mai nei file): SESSION_KEY, PASS_<SLUG> (es. PASS_STELLAIMMOBILIARE).

const ORIGINS = new Set(['https://bebroggi.it', 'https://www.bebroggi.it']);
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/; // anteprima in locale
const allowed = (origin) => ORIGINS.has(origin) || LOCAL.test(origin);
const SLUG_RE = /^[a-z0-9-]{3,40}$/;
const TOKEN_TTL = 60 * 60 * 24 * 30; // 30 giorni
const FAIL_MAX = 10; // tentativi sbagliati per ora e per IP
const MAX_BODY = 100_000;
const MAX_TEXT = 10_000;
const MAX_ITEMS = 40;
const MAX_BY = 80;
const enc = new TextEncoder();

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': allowed(origin) ? origin : 'https://bebroggi.it',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '600',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Vary': 'Origin'
  };
}

function reply(data, status, headers) {
  return new Response(data === null ? null : JSON.stringify(data), {
    status,
    headers: data === null ? headers : { ...headers, 'Content-Type': 'application/json; charset=utf-8' }
  });
}

const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uText = (text) => b64u(enc.encode(text));
function unb64uText(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
}

async function hmac(key, message) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(message));
}

// Confronto a tempo costante (si confrontano gli hash, così le lunghezze coincidono sempre).
async function same(a, b) {
  const [x, y] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b))
  ]);
  return crypto.subtle.timingSafeEqual(x, y);
}

async function makeToken(env, slug) {
  const body = b64uText(JSON.stringify({ f: slug, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL }));
  return `${body}.${b64u(await hmac(env.SESSION_KEY, body))}`;
}

async function tokenOk(env, request, slug) {
  const m = (request.headers.get('Authorization') || '').match(/^Bearer ([\w-]+)\.([\w-]+)$/);
  if (!m) return false;
  if (!(await same(b64u(await hmac(env.SESSION_KEY, m[1])), m[2]))) return false;
  try {
    const p = JSON.parse(unb64uText(m[1]));
    return p.f === slug && p.exp > Date.now() / 1000;
  } catch {
    return false;
  }
}

// Le chiavi ammesse nelle risposte: una per domanda, una per riga delle griglie, una per «Altro».
function allowedKeys(form) {
  const keys = new Set();
  for (const s of form.sections || []) {
    for (const q of s.questions || []) {
      if (q.type === 'grid') for (const r of q.rows || []) keys.add(`${q.id}.${r.id}`);
      else keys.add(q.id);
      if (q.other) keys.add(`${q.id}.altro`);
    }
  }
  return keys;
}

function cleanValue(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string') return v.length <= MAX_TEXT ? v : undefined;
  if (Array.isArray(v)) {
    if (v.length > MAX_ITEMS || v.some((x) => typeof x !== 'string' || x.length > 300)) return undefined;
    return v.length ? v : null;
  }
  return undefined;
}

async function loadForm(env, slug) {
  return env.Q.get(`form:${slug}`, 'json');
}

async function loadAnswers(env, slug) {
  return (await env.Q.get(`answers:${slug}`, 'json')) || { values: {}, versions: 0 };
}

function payload(form, state) {
  const { values, ...meta } = state;
  return { form, answers: values || {}, meta };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const h = cors(origin);
    if (request.method === 'OPTIONS') return reply(null, 204, h);

    const parts = new URL(request.url).pathname.split('/').filter(Boolean);
    if (parts[0] !== 'api') return reply(null, 404, h);

    let body = null;
    if (request.method === 'POST' || request.method === 'PATCH') {
      const raw = await request.text();
      if (raw.length > MAX_BODY) return reply({ error: 'too_large' }, 413, h);
      try {
        body = JSON.parse(raw || '{}');
      } catch {
        return reply({ error: 'bad_json' }, 400, h);
      }
    }

    // POST /api/login  { form, password }
    if (parts[1] === 'login' && request.method === 'POST') {
      const slug = String(body.form || '');
      if (!SLUG_RE.test(slug)) return reply({ error: 'not_found' }, 404, h);
      const secret = env[`PASS_${slug.toUpperCase().replace(/-/g, '_')}`];
      const form = secret ? await loadForm(env, slug) : null;
      if (!form) return reply({ error: 'not_found' }, 404, h);

      const ip = request.headers.get('CF-Connecting-IP') || 'x';
      const failKey = `fail:${slug}:${ip}`;
      const fails = Number((await env.Q.get(failKey)) || 0);
      if (fails >= FAIL_MAX) return reply({ error: 'too_many' }, 429, h);

      if (!(await same(String(body.password || '').trim(), secret))) {
        await env.Q.put(failKey, String(fails + 1), { expirationTtl: 3600 });
        return reply({ error: 'wrong_password' }, 401, h);
      }
      const token = await makeToken(env, slug);
      return reply({ token, ...payload(form, await loadAnswers(env, slug)) }, 200, h);
    }

    // /api/forms/<slug>[/answers|/log]
    if (parts[1] === 'forms' && SLUG_RE.test(parts[2] || '')) {
      const slug = parts[2];
      if (!(await tokenOk(env, request, slug))) return reply({ error: 'unauthorized' }, 401, h);
      const form = await loadForm(env, slug);
      if (!form) return reply({ error: 'not_found' }, 404, h);

      if (!parts[3] && request.method === 'GET') {
        return reply(payload(form, await loadAnswers(env, slug)), 200, h);
      }

      if (parts[3] === 'answers' && request.method === 'PATCH') {
        const keys = allowedKeys(form);
        const changes = body.changes && typeof body.changes === 'object' ? body.changes : {};
        const by = String(body.by || '').trim().slice(0, MAX_BY);
        const clean = {};
        for (const [k, v] of Object.entries(changes)) {
          if (!keys.has(k)) return reply({ error: 'unknown_field', field: k }, 400, h);
          const c = cleanValue(v);
          if (c === undefined) return reply({ error: 'bad_value', field: k }, 400, h);
          clean[k] = c;
        }
        const done = body.done === true;
        if (!Object.keys(clean).length && !done) return reply({ error: 'empty' }, 400, h);

        const state = await loadAnswers(env, slug);
        state.values = state.values || {};
        for (const [k, v] of Object.entries(clean)) {
          if (v === null) delete state.values[k];
          else state.values[k] = v;
        }
        const at = new Date().toISOString();
        state.versions = (state.versions || 0) + 1;
        state.updatedAt = at;
        state.updatedBy = by || null;
        if (done) {
          state.submittedAt = at;
          state.submittedBy = by || null;
        }
        await env.Q.put(`answers:${slug}`, JSON.stringify(state));
        const rnd = crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
        await env.Q.put(`log:${slug}:${at}:${rnd}`, JSON.stringify({ at, by, done, changes: clean }), {
          metadata: { at, by: by.slice(0, 60), n: Object.keys(clean).length, done }
        });
        const { values, ...meta } = state;
        return reply({ meta }, 200, h);
      }

      if (parts[3] === 'log' && request.method === 'GET') {
        const entries = [];
        let cursor;
        do {
          const page = await env.Q.list({ prefix: `log:${slug}:`, cursor });
          for (const k of page.keys) if (k.metadata) entries.push(k.metadata);
          cursor = page.list_complete ? undefined : page.cursor;
        } while (cursor && entries.length < 5000);
        return reply({ entries: entries.reverse().slice(0, 300), total: entries.length }, 200, h);
      }
    }

    return reply({ error: 'not_found' }, 404, h);
  }
};
