/* Questionari privati dei clienti (bebroggi.it/<cliente>/).
   La pagina pubblica mostra solo l'accesso. Con la password giusta il Worker
   (workers/questionari.js) restituisce domande e risposte; ogni modifica si salva da sola,
   con il nome di chi compila, e finisce nel registro. Se la rete manca, le modifiche
   restano su questo dispositivo e partono appena torna. */
(() => {
  'use strict';

  let API = 'https://bebroggi-questionari.bebroggi.workers.dev/api';
  const NATO = { a: 'Alfa', b: 'Bravo', c: 'Charlie', d: 'Delta', e: 'Echo', f: 'Foxtrot', g: 'Golf', h: 'Hotel', i: 'India', l: 'Lima', s: 'Sierra', t: 'Tango' };
  const doc = document;
  const $ = (s, r = doc) => r.querySelector(s);

  let slug = doc.body.dataset.form;
  // in anteprima locale: ?form=prova per un altro questionario, ?api=http://localhost:8787/api per il Worker locale
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    const qs = new URLSearchParams(location.search);
    if (qs.get('form')) slug = qs.get('form');
    if (/^http:\/\/(localhost|127\.0\.0\.1):\d+\/api$/.test(qs.get('api') || '')) API = qs.get('api');
  }

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* memoria non disponibile */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* idem */ } }
  };
  const K = { token: `q:${slug}:token`, by: `q:${slug}:by`, pending: `q:${slug}:pending` };

  const ui = {
    gate: $('#gate'), app: $('#app'), form: $('#gate-form'), pw: $('#gate-pw'), eye: $('#gate-eye'),
    err: $('#gate-err'), go: $('#gate-go'), status: $('#q-status'), statusText: $('#q-status-text'),
    out: $('#q-logout'), head: doc.querySelector('.masthead')
  };

  let token = store.get(K.token);
  let form = null;
  let values = {};
  let meta = {};
  let pending = {};
  try { pending = JSON.parse(store.get(K.pending) || '{}') || {}; } catch { pending = {}; }
  let timer = 0;
  let inflight = false;
  let retry = 0;
  const questions = []; // { q, sec, node, keys }

  const fmt = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
  const fmtTime = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
  const when = (iso) => (iso ? fmt.format(new Date(iso)) : '');

  function el(tag, attrs, ...kids) {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v === null || v === undefined) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
    return n;
  }

  function flag(letter, cls = 'flag') {
    const NS = 'http://www.w3.org/2000/svg';
    const s = doc.createElementNS(NS, 'svg');
    s.setAttribute('class', cls);
    s.setAttribute('viewBox', '0 0 30 20');
    s.setAttribute('aria-hidden', 'true');
    const u = doc.createElementNS(NS, 'use');
    u.setAttribute('href', `#f-${letter}`);
    s.append(u);
    return s;
  }

  async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(API + path, { ...opts, headers });
    let data = null;
    try { data = await res.json(); } catch { /* risposta vuota */ }
    return { ok: res.ok, status: res.status, data };
  }

  /* ─── Accesso ─── */

  function showGate(message) {
    ui.app.hidden = true;
    ui.gate.hidden = false;
    ui.out.hidden = true;
    ui.status.hidden = true;
    ui.head.style.setProperty('--p', 0);
    setGateError(message || '');
  }

  function setGateError(msg) {
    ui.err.textContent = msg;
    if (msg) ui.pw.setAttribute('aria-invalid', 'true');
    else ui.pw.removeAttribute('aria-invalid');
  }

  ui.eye.addEventListener('click', () => {
    const show = ui.pw.type === 'password';
    ui.pw.type = show ? 'text' : 'password';
    ui.eye.textContent = show ? 'Nascondi' : 'Mostra';
    ui.eye.setAttribute('aria-pressed', String(show));
  });

  ui.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = ui.pw.value;
    if (!password.trim()) {
      setGateError('Scrivete la password che vi ho mandato.');
      ui.pw.focus();
      return;
    }
    ui.go.setAttribute('aria-busy', 'true');
    ui.go.disabled = true;
    setGateError('');
    let r = null;
    try {
      token = null;
      r = await api('/login', { method: 'POST', body: JSON.stringify({ form: slug, password }) });
    } catch { r = null; }
    ui.go.removeAttribute('aria-busy');
    ui.go.disabled = false;
    if (r && r.ok) {
      token = r.data.token;
      store.set(K.token, token);
      ui.pw.value = '';
      start(r.data, true);
      return;
    }
    const msg = !r ? 'Connessione non riuscita. Controllate la rete e riprovate.'
      : r.status === 401 ? 'Password non corretta. Controllate maiuscole e spazi.'
      : r.status === 429 ? 'Troppi tentativi. Riprovate tra un’ora, oppure scrivetemi.'
      : 'Questo questionario non è disponibile. Scrivetemi e lo sistemo.';
    setGateError(msg);
    ui.pw.focus();
  });

  ui.out.addEventListener('click', async () => {
    if (Object.keys(pending).length) await save();
    token = null;
    store.del(K.token);
    showGate('');
    ui.pw.focus();
  });

  /* ─── Questionario ─── */

  function start(data, fromLogin) {
    form = data.form;
    values = data.answers || {};
    meta = data.meta || {};
    for (const [k, v] of Object.entries(pending)) {
      if (v === null) delete values[k];
      else values[k] = v;
    }
    render();
    ui.gate.hidden = true;
    ui.app.hidden = false;
    ui.out.hidden = false;
    ui.status.hidden = false;
    for (const t of ui.app.querySelectorAll('textarea')) fit(t);
    setStatus(Object.keys(pending).length ? 'dirty' : 'saved');
    refresh();
    if (Object.keys(pending).length) schedule(800);
    const target = location.hash && doc.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView();
    else if (fromLogin) $('#q-title').focus();
  }

  function keysOf(q) {
    const keys = q.type === 'grid' ? q.rows.map((r) => `${q.id}.${r.id}`) : [q.id];
    if (q.other) keys.push(`${q.id}.altro`);
    return keys;
  }

  const filled = (v) => (Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.trim() !== '' : v !== null && v !== undefined);

  function render() {
    questions.length = 0;
    ui.app.textContent = '';
    doc.title = `${form.title} · ${form.client} — Alberto Broggi`;

    // intestazione
    const who = el('input', { class: 'qin', id: 'q-who', type: 'text', autocomplete: 'name', 'aria-describedby': 'q-who-help', maxlength: '80' });
    who.value = store.get(K.by) || '';
    who.addEventListener('change', () => store.set(K.by, who.value.trim()));

    const index = el('ol', { class: 'q-index mono', 'aria-label': 'Sezioni' },
      form.sections.map((s) => el('li', {},
        el('a', { href: `#sez-${s.id}`, 'data-sec': s.id },
          flag(s.flag), el('b', { text: s.flag.toUpperCase() }), el('span', { text: s.title }), el('small', { 'data-count': s.id }))))
    );

    ui.app.append(
      el('header', { class: 'q-head wrap' },
        el('div', { class: 'q-head__grid' },
          el('p', { class: 'q-kicker mono', text: 'Area riservata' }),
          el('div', {},
            el('h1', { class: 'q-title', id: 'q-title', tabindex: '-1' }, `${form.title}: `, el('em', { text: form.subject.toLowerCase() })),
            el('dl', { class: 'q-card' },
              row('Cliente', form.client),
              row('Preparato da', form.preparedBy),
              row('Data', form.date),
              row('Tempo', `circa ${form.minutes} minuti, anche in più volte`)
            ),
            el('div', { class: 'q-intro' }, form.intro.map((p) => el('p', { text: p }))),
            el('div', { class: 'q-who' },
              el('label', { for: 'q-who', text: 'Chi sta compilando?' }),
              who,
              el('p', { id: 'q-who-help', text: 'Nome e ruolo. Resta accanto a ogni salvataggio nel registro delle modifiche, così sappiamo chi ha scritto cosa.' })
            ),
            index,
            el('p', { class: 'q-progress mono', id: 'q-progress' })
          )
        )
      )
    );

    for (const s of form.sections) ui.app.append(section(s));
    ui.app.append(ending());
  }

  function row(label, value) {
    return el('div', {}, el('dt', { class: 'mono', text: label }), el('dd', { text: value }));
  }

  function section(s) {
    const list = el('div', {});
    s.questions.forEach((q, i) => list.append(question(q, s, i + 1)));
    return el('section', { class: 'qs wrap', id: `sez-${s.id}`, 'aria-labelledby': `sez-${s.id}-t` },
      el('div', { class: 'qs__label' },
        flag(s.flag),
        el('span', { class: 'qs__name mono', text: `${s.flag.toUpperCase()} · ${NATO[s.flag] || ''}` }),
        el('h2', { class: 'qs__title', id: `sez-${s.id}-t`, text: s.title }),
        el('p', { class: 'qs__count mono', 'data-count': s.id })
      ),
      el('div', {}, s.lead ? el('p', { class: 'qs__lead', text: s.lead }) : null, list)
    );
  }

  function question(q, s, n) {
    const id = `q-${q.id}`;
    const num = el('span', { class: 'qq__n mono', 'aria-hidden': 'true', text: `${s.flag.toUpperCase()}${n}` });
    const hintId = q.hint ? `${id}-hint` : null;
    const hint = q.hint ? el('p', { class: 'qq__hint', id: hintId, text: q.hint }) : null;
    const node = el('div', { class: 'qq', id: `d-${q.id}` });
    let ctl;

    if (q.type === 'text' || q.type === 'textarea') {
      const field = q.type === 'text'
        ? el('input', { class: 'qin', id, type: 'text', 'data-key': q.id, 'aria-describedby': hintId })
        : el('textarea', { class: 'qin', id, rows: '4', 'data-key': q.id, 'aria-describedby': hintId });
      field.value = values[q.id] || '';
      ctl = el('div', { class: 'qq__ctl' }, field, q.type === 'textarea' ? el('div', { class: 'qq__print', 'data-print': q.id, 'aria-hidden': 'true' }) : null);
      node.append(el('div', { class: 'qq__head' }, num, el('label', { class: 'qq__label', for: id, text: q.label })), hint, ctl);
    } else if (q.type === 'grid') {
      ctl = el('div', { class: 'qq__ctl qgrid' }, q.rows.map((r) => {
        const rid = `${id}-${r.id}`;
        const key = `${q.id}.${r.id}`;
        const input = el('input', { id: rid, type: 'text', inputmode: 'decimal', autocomplete: 'off', 'data-key': key, 'aria-describedby': r.suffix ? `${rid}-u` : null });
        input.value = values[key] || '';
        return el('div', { class: 'qgrid__row' },
          el('label', { for: rid, text: r.label }),
          el('div', { class: 'qgrid__in' }, input, r.suffix ? el('span', { id: `${rid}-u`, text: r.suffix }) : null));
      }));
      node.append(el('fieldset', { 'aria-describedby': hintId },
        el('legend', { class: 'qq__head' }, num, el('span', { class: 'qq__label', text: q.label })), hint, ctl));
    } else {
      const multi = q.type === 'multi';
      const current = values[q.id];
      const chips = el('div', { class: 'chips' }, q.options.map((opt) => {
        const input = el('input', { type: multi ? 'checkbox' : 'radio', name: id, value: opt, 'data-key': q.id, 'data-kind': q.type });
        input.checked = multi ? Array.isArray(current) && current.includes(opt) : current === opt;
        if (!multi && input.checked) input.dataset.was = '1';
        return el('label', { class: 'chip' }, input, el('span', { text: opt }));
      }));
      ctl = el('div', { class: 'qq__ctl' }, chips);
      if (q.other) {
        const oid = `${id}-altro`;
        const other = el('input', { class: 'qin', id: oid, type: 'text', 'data-key': `${q.id}.altro` });
        other.value = values[`${q.id}.altro`] || '';
        ctl.append(el('div', { class: 'other' }, el('label', { for: oid, text: 'Altro (scrivete qui)' }), other));
      }
      node.append(el('fieldset', { 'aria-describedby': hintId },
        el('legend', { class: 'qq__head' }, num, el('span', { class: 'qq__label', text: q.label })), hint, ctl));
    }

    questions.push({ q, sec: s, node, keys: keysOf(q) });
    return node;
  }

  function ending() {
    const done = el('div', { class: 'q-end__done', id: 'q-done', tabindex: '-1', hidden: true });
    const finish = el('button', { class: 'btn', type: 'button', id: 'q-finish' }, 'Ho finito ', el('span', { class: 'arr arr--right', 'aria-hidden': 'true', text: '→' }));
    const print = el('button', { class: 'btn btn--ghost', type: 'button', text: 'Stampa o salva in PDF' });
    const out = el('button', { class: 'btn btn--ghost', type: 'button', text: 'Esci' });
    finish.addEventListener('click', onFinish);
    print.addEventListener('click', () => window.print());
    out.addEventListener('click', () => ui.out.click());

    const list = el('ol', {});
    const log = el('details', { class: 'q-log' }, el('summary', { text: 'Registro delle modifiche' }), list);
    log.addEventListener('toggle', () => { if (log.open) loadLog(list); });

    return el('section', { class: 'q-end wrap', 'aria-labelledby': 'q-end-t' },
      el('div', { class: 'qs__label' }, flag('i'), el('span', { class: 'qs__name mono', text: 'I · India' })),
      el('div', {},
        el('h2', { id: 'q-end-t', text: 'Quando avete finito' }),
        el('p', { class: 'q-end__lead', text: 'Premete «Ho finito»: le risposte restano modificabili e ogni cambiamento successivo resta nel registro. Ci sentiamo per lo studio preliminare.' }),
        done,
        el('div', { class: 'q-actions' }, finish, print, out),
        log
      )
    );
  }

  async function onFinish() {
    const btn = $('#q-finish');
    btn.setAttribute('aria-busy', 'true');
    btn.disabled = true;
    clearTimeout(timer);
    const ok = await save({ done: true });
    btn.removeAttribute('aria-busy');
    btn.disabled = false;
    if (ok) $('#q-done').focus();
  }

  async function loadLog(list) {
    list.textContent = '';
    list.append(el('li', {}, el('span', { text: 'Carico il registro…' })));
    let r = null;
    try { r = await api(`/forms/${slug}/log`); } catch { r = null; }
    list.textContent = '';
    if (!r || !r.ok) {
      list.append(el('li', {}, el('span', { text: 'Registro non disponibile in questo momento.' })));
      return;
    }
    if (!r.data.entries.length) {
      list.append(el('li', {}, el('span', { text: 'Ancora nessun salvataggio.' })));
      return;
    }
    for (const e of r.data.entries) {
      const what = e.done ? 'ha segnato il questionario come completo' : `${e.n} ${e.n === 1 ? 'risposta salvata' : 'risposte salvate'}`;
      list.append(el('li', {}, el('time', { datetime: e.at, text: when(e.at) }), el('span', { text: `${e.by || 'Senza nome'}: ${what}` })));
    }
    if (r.data.total > r.data.entries.length) {
      list.append(el('li', {}, el('span', { text: `…e altri ${r.data.total - r.data.entries.length} salvataggi precedenti.` })));
    }
  }

  /* ─── Modifiche e salvataggio ─── */

  function readKey(target) {
    const key = target.dataset.key;
    if (target.dataset.kind === 'multi') {
      return [key, [...ui.app.querySelectorAll(`input[data-key="${key}"]:checked`)].map((i) => i.value)];
    }
    if (target.dataset.kind === 'choice') {
      const on = ui.app.querySelector(`input[data-key="${key}"]:checked`);
      return [key, on ? on.value : null];
    }
    return [key, target.value];
  }

  function setValue(key, value) {
    const v = filled(value) ? value : null;
    if (v === null) delete values[key];
    else values[key] = v;
    pending[key] = v;
    store.set(K.pending, JSON.stringify(pending));
    refresh();
  }

  function onInput(e) {
    const t = e.target;
    if (!t.dataset || !t.dataset.key || t.dataset.kind) return;
    if (t.tagName === 'TEXTAREA') fit(t);
    setValue(...readKey(t));
    schedule(1800);
  }

  function onChange(e) {
    const t = e.target;
    if (!t.dataset || !t.dataset.key) return;
    if (!t.dataset.kind) { schedule(300); return; }
    setValue(...readKey(t));
    schedule(700);
  }

  // un'opzione già scelta si toglie cliccandola di nuovo
  doc.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || t.type !== 'radio' || !t.dataset.key) return;
    if (t.dataset.was === '1') {
      t.checked = false;
      t.dataset.was = '';
      setValue(t.dataset.key, null);
      schedule(700);
    }
    for (const r of ui.app.querySelectorAll(`input[data-key="${t.dataset.key}"]`)) r.dataset.was = r.checked ? '1' : '';
  });

  function schedule(ms) {
    clearTimeout(timer);
    setStatus('dirty');
    timer = setTimeout(() => save(), ms);
  }

  async function save(extra = {}) {
    if (inflight) { schedule(700); return false; }
    clearTimeout(timer);
    const changes = { ...pending };
    if (!Object.keys(changes).length && !extra.done) { setStatus('saved'); return true; }
    if (!navigator.onLine) { setStatus('offline'); return false; }
    inflight = true;
    setStatus('saving');
    let r = null;
    try {
      r = await api(`/forms/${slug}/answers`, { method: 'PATCH', body: JSON.stringify({ changes, by: who(), ...extra }) });
    } catch { r = null; }
    inflight = false;

    if (r && r.ok) {
      for (const [k, v] of Object.entries(changes)) {
        if (JSON.stringify(pending[k]) === JSON.stringify(v)) delete pending[k];
      }
      store.set(K.pending, JSON.stringify(pending));
      meta = r.data.meta || meta;
      retry = 0;
      if (Object.keys(pending).length) schedule(600);
      else setStatus('saved');
      refresh();
      return true;
    }
    if (r && r.status === 401) {
      showGate('La sessione è scaduta: rientrate con la password. Le risposte non ancora salvate restano su questo dispositivo.');
      ui.pw.focus();
      return false;
    }
    if (r && r.status === 400) {
      setStatus('error', 'Una risposta non è stata accettata: scrivetemi');
      return false;
    }
    retry = Math.min(retry + 1, 5);
    setStatus('error');
    timer = setTimeout(() => save(extra), [3, 6, 12, 30, 60][retry - 1] * 1000);
    return false;
  }

  function who() {
    const w = $('#q-who');
    const v = (w && w.value.trim()) || store.get(K.by) || '';
    if (v) store.set(K.by, v);
    return v;
  }

  function setStatus(state, text) {
    ui.status.dataset.state = state;
    const t = text
      || (state === 'saved' ? (meta.updatedAt ? `Salvato alle ${fmtTime.format(new Date(meta.updatedAt))}` : 'Pronto')
        : state === 'saving' ? 'Salvataggio…'
        : state === 'dirty' ? 'Modifiche da salvare'
        : state === 'offline' ? 'Offline: salvo appena torna la rete'
        : 'Non salvato: riprovo tra poco');
    if (ui.statusText.textContent !== t) ui.statusText.textContent = t;
  }

  function refresh() {
    let total = 0;
    let done = 0;
    const bySec = {};
    for (const { q, sec, node, keys } of questions) {
      const ok = keys.some((k) => filled(values[k]));
      node.toggleAttribute('data-done', ok);
      bySec[sec.id] = bySec[sec.id] || { n: 0, done: 0 };
      bySec[sec.id].n += 1;
      if (ok) bySec[sec.id].done += 1;
      total += 1;
      if (ok) done += 1;
      void q;
    }
    for (const c of ui.app.querySelectorAll('[data-count]')) {
      const s = bySec[c.dataset.count];
      if (!s) continue;
      c.textContent = c.tagName === 'SMALL' ? `${s.done}/${s.n}` : `${s.done} di ${s.n} con risposta`;
      c.toggleAttribute('data-full', s.done === s.n);
      if (c.tagName === 'SMALL') c.parentElement.toggleAttribute('data-full', s.done === s.n);
    }
    const p = $('#q-progress');
    if (p) {
      p.textContent = '';
      p.append(el('b', { text: `${done} di ${total}` }), ' domande con una risposta');
    }
    ui.head.style.setProperty('--p', total ? (done / total).toFixed(3) : 0);

    const box = $('#q-done');
    if (box) {
      if (meta.submittedAt) {
        box.hidden = false;
        box.textContent = `Segnato come completo il ${when(meta.submittedAt)}${meta.submittedBy ? ` da ${meta.submittedBy}` : ''}. Grazie: potete continuare a modificare quando volete.`;
      } else box.hidden = true;
    }
  }

  function fit(t) {
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + 2}px`;
  }

  ui.app.addEventListener('input', onInput);
  ui.app.addEventListener('change', onChange);
  window.addEventListener('online', () => { if (Object.keys(pending).length) save(); });
  doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden' && Object.keys(pending).length) save(); });
  window.addEventListener('beforeunload', (e) => {
    if (Object.keys(pending).length) { save(); e.preventDefault(); e.returnValue = ''; }
  });
  window.addEventListener('beforeprint', () => {
    for (const d of ui.app.querySelectorAll('[data-print]')) d.textContent = values[d.dataset.print] || '';
  });

  /* ─── Avvio ─── */
  (async () => {
    if (!token) { showGate(''); return; }
    let r = null;
    try { r = await api(`/forms/${slug}`); } catch { r = null; }
    if (r && r.ok) { start(r.data, false); return; }
    if (r && r.status === 401) { token = null; store.del(K.token); }
    showGate(r ? '' : 'Connessione non riuscita. Controllate la rete e riprovate.');
  })();
})();
