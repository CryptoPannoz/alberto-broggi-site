// Questionari privati per i clienti: bebroggi.it/<cliente>/ (es. /stellaimmobiliare/).
// La pagina è statica e pubblica: le domande e le risposte stanno qui, dietro una password.
//
// KV (binding Q):
//   form:<slug>            le domande (JSON caricato a mano da un file fuori da git)
//   answers:<slug>         lo stato attuale delle risposte
//   log:<slug>:<iso>:<rnd> ogni salvataggio: chi, quando, quali campi (con i valori)
//   fail:<slug>:<ip>       tentativi di password sbagliati nell'ultima ora
//   notify:<slug>          l'ultimo avviso email mandato ad Alberto (vedi «Avvisi» più sotto)
//   seen:<slug>            c'è stato un avviso di apertura nelle ultime OPEN_QUIET ore (scade da solo)
// Segreti (wrangler secret put, mai nei file): SESSION_KEY, PASS_<SLUG> (es. PASS_STELLAIMMOBILIARE),
// MAIL_URL e MAIL_KEY (relè Apps Script in workers/preventivi-mail/, con una chiave sua).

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

/* ─── Avvisi ad Alberto quando un cliente compila ─── */
// Ogni 10 minuti (cron) si guarda se le risposte sono cambiate dall'ultimo avviso. L'email parte dopo
// QUIET_MIN minuti senza modifiche (così arriva una sola email per ogni volta che il cliente compila),
// oppure subito quando il questionario viene segnato come completo. Va al proprietario del relè
// Apps Script (workers/preventivi-mail/, `perMe`): il suo indirizzo non sta scritto da nessuna parte.
// KV: notify:<slug> = { versions, at, submittedAt, values } al momento dell'ultimo avviso.

const SITE = 'https://bebroggi.it';
const QUIET_MIN = 15; // per le prove in locale: --var QUIET_MIN:0
const MAX_SHOWN = 4000; // caratteri per risposta nell'email
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const filled = (v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length);
const rome = (iso, opts) => new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', ...opts }).format(new Date(iso));
const day = (iso) => rome(iso, { weekday: 'long', day: 'numeric', month: 'long' });
const hour = (iso) => rome(iso, { hour: '2-digit', minute: '2-digit' });

async function relay(env, message) {
  if (!env.MAIL_URL || !env.MAIL_KEY) return false;
  try {
    const res = await fetch(env.MAIL_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ key: env.MAIL_KEY, message }),
      redirect: 'follow',
      signal: AbortSignal.timeout(25_000)
    });
    const data = await res.json().catch(() => null);
    return Boolean(res.ok && data && data.ok);
  } catch {
    return false;
  }
}

// Le domande in ordine, con le chiavi che usano nelle risposte (come nella pagina).
function questionList(form) {
  const list = [];
  (form.sections || []).forEach((s, i) => {
    for (const q of s.questions || []) {
      const keys = q.type === 'grid' ? (q.rows || []).map((r) => `${q.id}.${r.id}`) : [q.id];
      if (q.other) keys.push(`${q.id}.altro`);
      list.push({ n: i + 1, section: s.title, q, keys });
    }
  });
  return list;
}

function answerText({ q }, values) {
  const v = (k) => values[k];
  const show = (x) => (Array.isArray(x) ? x.join(', ') : String(x));
  const lines = [];
  if (q.type === 'grid') {
    for (const r of q.rows || []) {
      const x = v(`${q.id}.${r.id}`);
      if (filled(x)) lines.push(`${r.label}: ${show(x)}${r.suffix ? ` ${r.suffix}` : ''}`);
    }
  } else if (filled(v(q.id))) lines.push(show(v(q.id)));
  if (filled(v(`${q.id}.altro`))) lines.push(`Altro: ${v(`${q.id}.altro`)}`);
  const text = lines.join('\n');
  return text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}…` : text;
}

async function sessionLog(env, slug, since) {
  const entries = [];
  let cursor;
  do {
    const page = await env.Q.list({ prefix: `log:${slug}:`, cursor });
    for (const k of page.keys) if (k.metadata && (!since || k.metadata.at > since)) entries.push(k.metadata);
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return entries;
}

function emailBody(form, slug, state, changed, log, totals) {
  const client = String(form.client || slug).split(' · ')[0];
  const names = [...new Set(log.map((e) => String(e.by || '').trim()).filter(Boolean))];
  const who = names.length ? names.join(', ') : 'Qualcuno (senza indicare il nome)';
  const first = log.length ? log[0].at : state.updatedAt;
  const last = state.updatedAt;
  const when = day(first) !== day(last)
    ? `da ${day(first)} alle ${hour(first)} a ${day(last)} alle ${hour(last)}`
    : hour(first) === hour(last)
      ? `${day(first)} alle ${hour(last)}`
      : `${day(first)}, dalle ${hour(first)} alle ${hour(last)}`;
  const submitted = state.submittedAt
    ? `segnato come completo ${day(state.submittedAt)} alle ${hour(state.submittedAt)}`
    : 'non ancora segnato come completo';

  const p = 'margin:0 0 12px';
  const parts = [
    `<p style="${p}">${esc(who)} ha lavorato sul questionario ${esc(when)} (ora italiana).</p>`,
    `<p style="${p}">Domande con risposta: <b>${totals.done} su ${totals.total}</b>. Questionario ${esc(submitted)}.</p>`
  ];
  if (changed.length) {
    parts.push(`<p style="margin:20px 0 4px;font-weight:bold">Risposte nuove o modificate (${changed.length})</p>`);
    let sec = null;
    for (const item of changed) {
      if (item.section !== sec) {
        sec = item.section;
        parts.push(`<p style="margin:18px 0 6px;padding-bottom:4px;border-bottom:1px solid #d9d9d9;color:#555">${item.n}. ${esc(sec)}</p>`);
      }
      const a = answerText(item, state.values || {});
      parts.push(
        `<p style="margin:0 0 2px;font-weight:bold">${esc(item.q.label)}</p>` +
        `<p style="${p};white-space:pre-wrap">${a ? esc(a) : '<i style="color:#777">risposta cancellata</i>'}</p>`
      );
    }
  }
  parts.push(
    `<p style="margin:24px 0 12px"><a href="${SITE}/${slug}/" style="color:#0b3d91">Apri il questionario</a> (con la password) per vedere tutte le risposte.</p>`,
    `<p style="margin:0;color:#777;font-size:12px">Avviso automatico di bebroggi.it: parte 15 minuti dopo l'ultima modifica, oppure subito quando il questionario viene segnato come completo.</p>`
  );
  const subject = state.submittedAt && !totals.alreadySubmitted
    ? `Questionario ${client}: segnato come completo`
    : `Questionario ${client}: ${changed.length} ${changed.length === 1 ? 'risposta nuova o modificata' : 'risposte nuove o modificate'}`;
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a;max-width:640px">${parts.join('\n')}</div>`;
  const text = `${who} ha lavorato sul questionario ${when}. Domande con risposta: ${totals.done} su ${totals.total}. ${SITE}/${slug}/`;
  return { subject, html, text };
}

// Manda l'avviso per un questionario, se c'è qualcosa di nuovo e il cliente ha smesso di scrivere.
async function notify(env, slug, now = Date.now()) {
  const state = await env.Q.get(`answers:${slug}`, 'json');
  if (!state || !state.updatedAt) return 'vuoto';
  const sent = (await env.Q.get(`notify:${slug}`, 'json')) || { versions: 0, values: {} };
  if ((state.versions || 0) <= (sent.versions || 0)) return 'niente di nuovo';
  const justSubmitted = Boolean(state.submittedAt) && state.submittedAt !== sent.submittedAt;
  if (!justSubmitted && now - Date.parse(state.updatedAt) < Number(env.QUIET_MIN ?? QUIET_MIN) * 60_000) return 'sta ancora scrivendo';

  const form = await loadForm(env, slug);
  if (!form) return 'senza domande';
  const values = state.values || {};
  const before = sent.values || {};
  const list = questionList(form);
  const changed = list.filter(({ keys }) => keys.some((k) => JSON.stringify(values[k] ?? null) !== JSON.stringify(before[k] ?? null)));
  const mark = { versions: state.versions, at: new Date(now).toISOString(), submittedAt: state.submittedAt || null, values };
  if (!changed.length && !justSubmitted) {
    await env.Q.put(`notify:${slug}`, JSON.stringify(mark)); // solo salvataggi vuoti: niente email
    return 'nessuna risposta cambiata';
  }

  const totals = {
    total: list.length,
    done: list.filter(({ keys }) => keys.some((k) => filled(values[k]))).length,
    alreadySubmitted: !justSubmitted
  };
  const log = await sessionLog(env, slug, sent.at);
  const ok = await relay(env, { perMe: true, ...emailBody(form, slug, state, changed, log, totals) });
  if (!ok) return 'relè non raggiungibile, riprovo al prossimo giro';
  await env.Q.put(`notify:${slug}`, JSON.stringify(mark));
  return 'email inviata';
}

// Avviso di apertura: qualcuno è entrato con la password, oppure è tornato su un dispositivo già entrato.
// Al massimo un'email ogni OPEN_QUIET ore per questionario (anche Alberto, quando apre la pagina, la riceve).
const OPEN_QUIET = 3;

function device(ua) {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Macintosh|Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'dispositivo sconosciuto';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\/|FxiOS/.test(ua) ? 'Firefox'
    : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return browser ? `${os}, ${browser}` : os;
}

async function notifyOpen(env, slug, request, how) {
  if (!env.MAIL_URL || !env.MAIL_KEY) return 'relè non configurato';
  const key = `seen:${slug}`;
  if (await env.Q.get(key)) return 'già avvisato da poco';
  const now = new Date().toISOString();
  await env.Q.put(key, now, { expirationTtl: OPEN_QUIET * 3600 });

  const [form, state] = await Promise.all([loadForm(env, slug), loadAnswers(env, slug)]);
  if (!form) return 'senza domande';
  const values = state.values || {};
  const list = questionList(form);
  const done = list.filter(({ keys }) => keys.some((k) => filled(values[k]))).length;
  const client = String(form.client || slug).split(' · ')[0];
  const cf = request.cf || {};
  const place = [cf.city, cf.country].filter(Boolean).join(', ');
  const p = 'margin:0 0 12px';
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1a1a1a;max-width:640px">
<p style="${p}">Il questionario è stato aperto ${esc(day(now))} alle ${esc(hour(now))} (ora italiana), ${how === 'login' ? 'inserendo la password' : 'da un dispositivo già entrato in precedenza'}.</p>
<p style="${p}">Dispositivo: ${esc(device(request.headers.get('User-Agent') || ''))}${place ? `. Luogo approssimativo, dall'indirizzo IP: ${esc(place)}` : ''}.</p>
<p style="${p}">Domande con risposta finora: <b>${done} su ${list.length}</b>${state.submittedAt ? '. Il questionario è già segnato come completo' : ''}. Se qualcuno compila, arriva un'altra email 15 minuti dopo l'ultima modifica.</p>
<p style="margin:24px 0 12px"><a href="${SITE}/${slug}/" style="color:#0b3d91">Apri il questionario</a> (con la password).</p>
<p style="margin:0;color:#777;font-size:12px">Avviso automatico di bebroggi.it: al massimo uno ogni ${OPEN_QUIET} ore per questionario. Arriva anche quando apri la pagina tu.</p>
</div>`;
  const ok = await relay(env, {
    perMe: true,
    subject: `Questionario ${client}: aperto adesso`,
    html,
    text: `Il questionario ${client} è stato aperto ${day(now)} alle ${hour(now)}. Domande con risposta: ${done} su ${list.length}. ${SITE}/${slug}/`
  });
  if (!ok) {
    await env.Q.delete(key); // riprova alla prossima apertura
    return 'relè non raggiungibile';
  }
  return 'email inviata';
}

async function notifyAll(env) {
  const out = {};
  let cursor;
  do {
    const page = await env.Q.list({ prefix: 'answers:', cursor });
    for (const k of page.keys) {
      const slug = k.name.slice('answers:'.length);
      out[slug] = await notify(env, slug).catch((e) => `errore: ${e.message}`);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  console.log('avvisi questionari', JSON.stringify(out));
  return out;
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(notifyAll(env));
  },

  async fetch(request, env, ctx) {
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
      ctx.waitUntil(notifyOpen(env, slug, request, 'login').catch(() => null));
      return reply({ token, ...payload(form, await loadAnswers(env, slug)) }, 200, h);
    }

    // /api/forms/<slug>[/answers|/log]
    if (parts[1] === 'forms' && SLUG_RE.test(parts[2] || '')) {
      const slug = parts[2];
      if (!(await tokenOk(env, request, slug))) return reply({ error: 'unauthorized' }, 401, h);
      const form = await loadForm(env, slug);
      if (!form) return reply({ error: 'not_found' }, 404, h);

      if (!parts[3] && request.method === 'GET') {
        ctx.waitUntil(notifyOpen(env, slug, request, 'token').catch(() => null));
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
        if (done) ctx.waitUntil(notify(env, slug)); // questionario completo: avviso subito, senza aspettare il cron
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
