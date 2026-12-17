// Preventivi privati per i clienti: bebroggi.it/<codice>/ (es. /nou002/).
// La pagina è statica e pubblica: il testo del preventivo sta qui, dietro una password, e qui
// si firma. Dopo la firma partono due email dal Gmail di Alberto (una a lui, una al cliente)
// attraverso il relè Apps Script in workers/preventivi-mail/. Il Worker non conosce l'indirizzo
// di Alberto: la copia «per me» il relè la manda al proprietario dello script.
//
// KV (binding P):
//   doc:<slug>        il preventivo (JSON caricato a mano da un file fuori da git, _privato/preventivi/):
//                     { codice, rev, titolo, data, valido_fino, firma_per, firmatari[], html, email: { cliente: { to[], cc[] } | { perMe: true } } }
//                     firmatari: se c'è, firma solo una delle persone elencate (per conto di firma_per)
//   firma:<slug>      la firma: { nome, ruolo, modo, at, hash, ip, ua, png, mail: { io, cliente } }
//   fail:<slug>:<ip>  tentativi di password sbagliati nell'ultima ora
// Segreti (wrangler secret put, mai nei file): SESSION_KEY, MAIL_URL, MAIL_KEY, PASS_<SLUG> (es. PASS_NOU002).
// BROWSER (Browser Run di Cloudflare): stampa in PDF la copia firmata da allegare alle email; se non riesce,
// si allega la copia in HTML, così le email partono comunque.
// /api/crm/...: la CRM review di Noura (bebroggi.it/crm/), in workers/crm-review.js, con il suo database D1.

import puppeteer from '@cloudflare/puppeteer';
import { crmReview } from './crm-review.js';

const ORIGINS = new Set(['https://bebroggi.it', 'https://www.bebroggi.it']);
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/; // anteprima in locale
const allowed = (origin) => ORIGINS.has(origin) || LOCAL.test(origin);
const SITE = 'https://bebroggi.it';
const SLUG_RE = /^[a-z0-9-]{3,40}$/;
const TOKEN_TTL = 60 * 60 * 24 * 30; // 30 giorni
const FAIL_MAX = 10; // tentativi sbagliati per ora e per IP
const MAX_BODY = 600_000;
const MAX_PNG = 400_000; // caratteri del data URL della firma
const enc = new TextEncoder();

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': allowed(origin) ? origin : SITE,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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

const b64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const b64u = (buf) => b64(new Uint8Array(buf)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uText = (text) => b64u(enc.encode(text));
function unb64uText(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
}
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));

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

// La password si confronta senza spazi e senza maiuscole: «Prova 1» = «prova1».
const normPass = (s) => String(s || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();

async function makeToken(env, slug) {
  const body = b64uText(JSON.stringify({ d: slug, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL }));
  return `${body}.${b64u(await hmac(env.SESSION_KEY, body))}`;
}

async function tokenOk(env, request, slug) {
  const m = (request.headers.get('Authorization') || '').match(/^Bearer ([\w-]+)\.([\w-]+)$/);
  if (!m) return false;
  if (!(await same(b64u(await hmac(env.SESSION_KEY, m[1])), m[2]))) return false;
  try {
    const p = JSON.parse(unb64uText(m[1]));
    return p.d === slug && p.exp > Date.now() / 1000;
  } catch {
    return false;
  }
}

const passOf = (env, slug) => env[`PASS_${slug.toUpperCase().replace(/-/g, '_')}`];
const loadDoc = (env, slug) => env.P.get(`doc:${slug}`, 'json');
const loadFirma = (env, slug) => env.P.get(`firma:${slug}`, 'json');

// Data di oggi a Roma, come «2026-12-07».
const oggiRoma = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
const scaduto = (doc) => Boolean(doc.valido_fino && oggiRoma() > doc.valido_fino);

function firmaPubblica(f) {
  if (!f) return null;
  const { nome, ruolo, modo, at, hash, png, mail } = f;
  return { nome, ruolo, modo, at, hash, png, mail: { io: Boolean(mail?.io), cliente: Boolean(mail?.cliente) } };
}

async function payload(doc, firma) {
  const { email, html, ...meta } = doc; // gli indirizzi del cliente non escono dal Worker
  return { doc: { ...meta, html, hash: await sha256(html), scaduto: scaduto(doc) }, firma: firmaPubblica(firma) };
}

/* ─── Email ─── */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const quando = (iso) => new Intl.DateTimeFormat('it-IT', { dateStyle: 'long', timeStyle: 'medium', timeZone: 'Europe/Rome' }).format(new Date(iso));

function righe(doc, firma, slug, conIp) {
  const r = [
    ['Documento', `${doc.codice} · ${doc.rev}`],
    ['Firmato da', `${firma.nome} · ${firma.ruolo}`],
    ['Per conto di', doc.firma_per || '—'],
    ['Data e ora', `${quando(firma.at)} (ora italiana)`],
    ['Firma', firma.modo === 'scritta' ? 'nome scritto e confermato' : 'disegnata a mano'],
    ['Impronta del testo', `SHA-256 ${firma.hash}`],
    ['Pagina', `${SITE}/${slug}/`]
  ];
  if (conIp) r.push(['Indirizzo IP', firma.ip || '—'], ['Browser', firma.ua || '—']);
  return r;
}

function corpoEmail(doc, firma, slug, apertura, conIp, nota) {
  const td = 'padding:7px 12px 7px 0;border-bottom:1px solid #dde0e5;vertical-align:top;font:14px/1.45 Arial,sans-serif;';
  const rows = righe(doc, firma, slug, conIp)
    .map(([k, v]) => `<tr><td style="${td}color:#5d6470;white-space:nowrap">${esc(k)}</td><td style="${td}color:#0e1a2b;word-break:break-all">${esc(v)}</td></tr>`)
    .join('');
  return `<!doctype html><html lang="it"><body style="margin:0;padding:24px;background:#fff;color:#0e1a2b;font:15px/1.55 Arial,sans-serif">
<div style="max-width:620px">
<p style="margin:0 0 4px;font:600 12px Arial,sans-serif;letter-spacing:.07em;text-transform:uppercase;color:#5d6470">Alberto Broggi · preventivo firmato</p>
<h1 style="margin:0 0 14px;font:600 24px/1.2 Arial,sans-serif">${esc(doc.titolo)}</h1>
${apertura}
<table role="presentation" cellspacing="0" cellpadding="0" style="border-collapse:collapse;width:100%;margin:18px 0;border-top:2px solid #0e1a2b">${rows}</table>
<p style="margin:0 0 6px;font:600 12px Arial,sans-serif;letter-spacing:.07em;text-transform:uppercase;color:#5d6470">La firma</p>
<p style="margin:0 0 18px;padding:10px;border:1px solid #dde0e5;display:inline-block"><img src="cid:firma" alt="Firma di ${esc(firma.nome)}" width="300" style="display:block;width:300px;height:auto"></p>
<p style="margin:0;color:#5d6470;font-size:13px">${esc(nota)} Firma elettronica semplice (Regolamento UE 910/2014, art. 3; CAD, art. 20).</p>
</div></body></html>`;
}

// Nella copia le sezioni a tendina sono già aperte (si legge e si stampa senza script).
const aperto = (html) => html.replace(/<details\b(?![^>]*\sopen[\s>=])/g, '<details open');

function copiaFirmata(doc, firma, slug) {
  const rows = righe(doc, firma, slug, false)
    .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`)
    .join('');
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(doc.codice)} ${esc(doc.rev)} — firmato</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Google+Sans:wght@400..700&display=swap">
<link rel="stylesheet" href="${SITE}/assets/site.css"><link rel="stylesheet" href="${SITE}/assets/preventivo.css">
<style>body{font-family:"Google Sans",system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#0e1a2b;margin:0}.wrap{max-width:1000px;margin:0 auto;padding:24px}</style>
</head><body class="pv-copia"><main class="wrap"><article class="pv-doc">${aperto(doc.html)}</article>
<section class="pv-signed"><p class="mono">Firmato per accettazione</p>
<img class="pv-signed__img" src="${firma.png}" alt="Firma di ${esc(firma.nome)}">
<dl class="pv-audit">${rows}</dl></section></main></body></html>`;
}

// La copia firmata stampata in PDF dal browser di Cloudflare, con lo stesso foglio di stile della pagina
// (regole di stampa comprese). null se il browser non è disponibile o qualcosa non va.
async function pdfDellaCopia(env, html, doc) {
  if (!env.BROWSER) return null;
  let browser = null;
  try {
    browser = await puppeteer.launch(env.BROWSER);
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 20_000 });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '16mm', right: '16mm', bottom: '18mm', left: '16mm' },
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="width:100%;margin:0 16mm;display:flex;justify-content:space-between;font:8px Arial,sans-serif;color:#5d6470"><span>${esc(doc.codice)} · ${esc(doc.rev)} · copia firmata</span><span>pagina <span class="pageNumber"></span> di <span class="totalPages"></span></span></div>`
    });
    return pdf && pdf.length > 1000 ? new Uint8Array(pdf) : null;
  } catch (e) {
    console.log('PDF della copia non riuscito:', String(e).slice(0, 200));
    return null;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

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

// Manda le email che mancano (una al proprietario del relè, una al cliente) e salva l'esito.
async function inviaEmail(env, slug, doc, firma) {
  firma.mail = firma.mail || {};
  if (firma.mail.io && firma.mail.cliente) return firma;
  const png = firma.png.slice(firma.png.indexOf(',') + 1);
  const nomeFile = `${doc.codice}-${doc.rev}-firmato`.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  const copia = copiaFirmata(doc, firma, slug);
  const pdf = await pdfDellaCopia(env, copia, doc);
  const allegato = pdf
    ? { name: `${nomeFile}.pdf`, type: 'application/pdf', b64: b64(pdf) }
    : { name: `${nomeFile}.html`, type: 'text/html', b64: b64(enc.encode(copia)) };
  const nota = pdf
    ? 'In allegato la copia del documento firmato, in PDF.'
    : 'In allegato la copia del documento firmato: si apre con il browser e si può stampare o salvare in PDF.';
  const base = { inline: { firma: png }, attachments: [allegato] };
  firma.mail.allegato = pdf ? 'pdf' : 'html';

  const invii = [];
  if (!firma.mail.io) {
    invii.push(relay(env, {
      ...base,
      perMe: true,
      subject: `Firmato: ${doc.codice} ${doc.rev} — ${firma.nome}`,
      text: `${firma.nome} (${firma.ruolo}) ha firmato ${doc.codice} ${doc.rev} il ${quando(firma.at)}.`,
      html: corpoEmail(doc, firma, slug, `<p style="margin:0">${esc(firma.nome)} ha firmato il preventivo. Qui sotto i dati della firma, con indirizzo IP e browser.</p>`, true, nota)
    }).then((ok) => { firma.mail.io = ok; }));
  }
  // cliente.perMe: preventivo di prova, la copia «del cliente» torna al proprietario del relè
  const cliente = doc.email?.cliente;
  if (!firma.mail.cliente && (cliente?.perMe || cliente?.to?.length)) {
    invii.push(relay(env, {
      ...base,
      ...(cliente.perMe ? { perMe: true } : { to: cliente.to, cc: cliente.cc || [] }),
      subject: `${doc.codice} ${doc.rev} firmato — la vostra copia`,
      text: `Grazie: il preventivo ${doc.codice} ${doc.rev} è firmato. In allegato la copia.`,
      html: corpoEmail(doc, firma, slug, `<p style="margin:0">Grazie, il preventivo è firmato. Qui sotto i dati della firma; in allegato la vostra copia del documento.<br>Alberto</p>`, false, nota)
    }).then((ok) => { firma.mail.cliente = ok; }));
  }
  await Promise.all(invii);
  firma.mail.tentativi = (firma.mail.tentativi || 0) + 1;
  firma.mail.ultimo = new Date().toISOString();
  await env.P.put(`firma:${slug}`, JSON.stringify(firma));
  return firma;
}

// Se un'email non è partita (relè non ancora autorizzato, Gmail giù), si riprova alla prossima visita.
function riprova(ctx, env, slug, doc, firma) {
  if (firma && !(firma.mail?.io && firma.mail?.cliente) && (firma.mail?.tentativi || 0) < 50) {
    ctx.waitUntil(inviaEmail(env, slug, doc, firma));
  }
}

/* ─── Firma ─── */

function pngOk(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_PNG || !dataUrl.startsWith('data:image/png;base64,')) return false;
  try {
    const head = atob(dataUrl.slice(22, 22 + 12));
    return head.charCodeAt(0) === 0x89 && head.slice(1, 4) === 'PNG';
  } catch {
    return false;
  }
}

const testo = (v, min, max) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s.length >= min && s.length <= max ? s : null;
};

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';
    const h = cors(origin);
    if (request.method === 'OPTIONS') return reply(null, 204, h);

    const parts = new URL(request.url).pathname.split('/').filter(Boolean);
    if (parts[0] !== 'api') return reply(null, 404, h);

    let body = null;
    if (request.method === 'POST') {
      const raw = await request.text();
      if (raw.length > MAX_BODY) return reply({ error: 'too_large' }, 413, h);
      try {
        body = JSON.parse(raw || '{}');
      } catch {
        return reply({ error: 'bad_json' }, 400, h);
      }
    }

    // /api/crm/... la CRM review di Noura (workers/crm-review.js)
    if (parts[1] === 'crm') return crmReview({ request, env, parts, body: body || {}, h, reply, tokenOk });

    // POST /api/login  { doc, password }
    if (parts[1] === 'login' && request.method === 'POST') {
      const slug = String(body.doc || '');
      if (!SLUG_RE.test(slug)) return reply({ error: 'not_found' }, 404, h);
      const secret = passOf(env, slug);
      const doc = secret ? await loadDoc(env, slug) : null;
      if (!doc) return reply({ error: 'not_found' }, 404, h);

      const ip = request.headers.get('CF-Connecting-IP') || 'x';
      const failKey = `fail:${slug}:${ip}`;
      const fails = Number((await env.P.get(failKey)) || 0);
      if (fails >= FAIL_MAX) return reply({ error: 'too_many' }, 429, h);

      if (!(await same(normPass(body.password), normPass(secret)))) {
        await env.P.put(failKey, String(fails + 1), { expirationTtl: 3600 });
        return reply({ error: 'wrong_password' }, 401, h);
      }
      const firma = await loadFirma(env, slug);
      riprova(ctx, env, slug, doc, firma);
      return reply({ token: await makeToken(env, slug), ...(await payload(doc, firma)) }, 200, h);
    }

    // /api/docs/<slug>[/firma]
    if (parts[1] === 'docs' && SLUG_RE.test(parts[2] || '')) {
      const slug = parts[2];
      if (!(await tokenOk(env, request, slug))) return reply({ error: 'unauthorized' }, 401, h);
      const doc = await loadDoc(env, slug);
      if (!doc) return reply({ error: 'not_found' }, 404, h);

      if (!parts[3] && request.method === 'GET') {
        const firma = await loadFirma(env, slug);
        riprova(ctx, env, slug, doc, firma);
        return reply(await payload(doc, firma), 200, h);
      }

      // POST /api/docs/<slug>/firma  { nome, ruolo, consenso, hash, png, modo }
      if (parts[3] === 'firma' && request.method === 'POST') {
        const gia = await loadFirma(env, slug);
        if (gia) return reply({ error: 'gia_firmato', firma: firmaPubblica(gia) }, 409, h);
        if (scaduto(doc)) return reply({ error: 'scaduto' }, 410, h);

        const hash = await sha256(doc.html);
        if (body.hash !== hash) return reply({ error: 'cambiato' }, 409, h);
        if (body.consenso !== true) return reply({ error: 'consenso' }, 400, h);
        const nome = testo(body.nome, 3, 80);
        const ruolo = testo(body.ruolo, 2, 80);
        if (!nome) return reply({ error: 'bad_value', field: 'nome' }, 400, h);
        if (!ruolo) return reply({ error: 'bad_value', field: 'ruolo' }, 400, h);
        if (Array.isArray(doc.firmatari) && doc.firmatari.length && !doc.firmatari.includes(nome)) {
          return reply({ error: 'bad_value', field: 'nome' }, 400, h);
        }
        if (!pngOk(body.png)) return reply({ error: 'bad_value', field: 'png' }, 400, h);
        const modo = body.modo === 'scritta' ? 'scritta' : 'disegnata';

        let firma = {
          nome, ruolo, modo, hash,
          at: new Date().toISOString(),
          ip: request.headers.get('CF-Connecting-IP') || null,
          ua: (request.headers.get('User-Agent') || '').slice(0, 300),
          png: body.png,
          mail: { io: false, cliente: false }
        };
        await env.P.put(`firma:${slug}`, JSON.stringify(firma));
        firma = await inviaEmail(env, slug, doc, firma);
        return reply({ firma: firmaPubblica(firma) }, 200, h);
      }
    }

    return reply({ error: 'not_found' }, 404, h);
  }
};
