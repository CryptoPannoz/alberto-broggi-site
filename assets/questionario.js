/* Questionari privati dei clienti (bebroggi.it/<cliente>/).
   La pagina pubblica mostra solo l'accesso. Con la password giusta il Worker
   (workers/questionari.js) restituisce domande e risposte; ogni modifica si salva da sola,
   con il nome di chi compila, e finisce nel registro. Se la rete manca, le modifiche
   restano su questo dispositivo e partono appena torna. */
(() => {
  'use strict';

  let API = 'https://bebroggi-questionari.bebroggi.workers.dev/api';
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
  const K = { token: `q:${slug}:token`, by: `q:${slug}:by`, pending: `q:${slug}:pending`, step: `q:${slug}:step` };

  const ui = {
    gate: $('#gate'), app: $('#app'), form: $('#gate-form'), pw: $('#gate-pw'), eye: $('#gate-eye'),
    err: $('#gate-err'), go: $('#gate-go'), status: $('#q-status'), statusText: $('#q-status-text'),
    out: $('#q-logout')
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
  // Il questionario va a passi: introduzione, una sezione per schermata, invio.
  // Ogni passo ha il suo indirizzo (#sez-b), così il tasto Indietro del browser funziona.
  let steps = []; // { id, node, title, n }
  let cur = -1;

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
    doc.documentElement.classList.remove('q-on');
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
    doc.documentElement.classList.add('q-on');
    setStatus(Object.keys(pending).length ? 'dirty' : 'saved');
    refresh();
    if (Object.keys(pending).length) schedule(800);
    // si riparte dal passo nell'indirizzo, altrimenti da dove si era rimasti
    const asked = location.hash.slice(1);
    const id = stepIndex(asked) >= 0 ? asked : stepIndex(store.get(K.step)) >= 0 ? store.get(K.step) : 'inizio';
    if (asked !== id) history.replaceState(null, '', `#${id}`);
    cur = -1;
    show(id, fromLogin);
  }

  const stepIndex = (id) => steps.findIndex((s) => s.id === id);

  function show(id, focus = true) {
    const i = stepIndex(id);
    if (i < 0) return;
    const changed = i !== cur;
    cur = i;
    for (const s of steps) s.node.hidden = s.id !== id;
    store.set(K.step, id);

    const prev = steps[i - 1];
    const next = steps[i + 1];
    link(ui.app.querySelector('[data-go="prev"]'), prev, 'Passo precedente');
    link(ui.app.querySelector('[data-go="next"]'), next, 'Passo successivo');
    for (const a of ui.app.querySelectorAll('.q-seg')) {
      if (a.dataset.step === id) a.setAttribute('aria-current', 'step');
      else a.removeAttribute('aria-current');
    }
    const where = $('#q-where');
    const step = steps[i];
    if (where) where.textContent = ` · ${step.n ? `sezione ${step.n} di ${form.sections.length}` : step.title}`;

    for (const t of step.node.querySelectorAll('textarea')) fit(t);
    if (changed) {
      window.scrollTo({ top: 0, behavior: 'instant' }); // è un cambio di pagina: niente scorrimento morbido
      if (Object.keys(pending).length) save();
    }
    if (focus) {
      const h = step.node.querySelector('[data-step-title]');
      if (h) h.focus({ preventScroll: true });
    }
  }

  // i bottoni ← → della barra: link al passo vicino, spenti ai due estremi
  function link(a, step, label) {
    if (!a) return;
    if (step) {
      a.href = `#${step.id}`;
      a.removeAttribute('aria-disabled');
      a.setAttribute('aria-label', `${label}: ${step.title}`);
    } else {
      a.removeAttribute('href');
      a.setAttribute('aria-disabled', 'true');
      a.setAttribute('aria-label', label);
    }
  }

  function keysOf(q) {
    const keys = q.type === 'grid' ? q.rows.map((r) => `${q.id}.${r.id}`) : [q.id];
    if (q.other) keys.push(`${q.id}.altro`);
    return keys;
  }

  const filled = (v) => (Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? v.trim() !== '' : v !== null && v !== undefined);

  // Bozze dell'AI (form.ai.values, es. dalla registrazione di una call): una risposta resta «bozza»,
  // in blu, finché è identica alla bozza; appena il cliente la cambia diventa sua e torna nera.
  const own = Object.prototype.hasOwnProperty;
  const isAi = (k) => Boolean(form && form.ai && form.ai.values && own.call(form.ai.values, k)
    && filled(values[k]) && JSON.stringify(values[k]) === JSON.stringify(form.ai.values[k]));

  function render() {
    questions.length = 0;
    ui.app.textContent = '';
    doc.title = `${form.title} · ${form.client} — Alberto Broggi`;
    steps = [
      { id: 'inizio', title: 'introduzione' },
      ...form.sections.map((s, i) => ({ id: `sez-${s.id}`, sec: s.id, title: s.title, n: i + 1 })),
      { id: 'fine', title: 'invio' }
    ];

    // passo 0: intestazione e presentazione
    const who = el('input', { class: 'qin', id: 'q-who', type: 'text', autocomplete: 'name', 'aria-describedby': 'q-who-help', maxlength: '80' });
    who.value = store.get(K.by) || '';
    who.addEventListener('change', () => store.set(K.by, who.value.trim()));

    steps[0].node = el('section', { class: 'q-head q-step wrap', id: 'inizio', 'aria-labelledby': 'q-title' },
      el('h1', { class: 'q-title', id: 'q-title', tabindex: '-1', 'data-step-title': true, text: form.title }),
      el('p', { class: 'q-lead', text: form.subject }),
      el('dl', { class: 'q-card' },
        row('Cliente', form.client),
        row('Preparato da', form.preparedBy),
        row('Data', form.date),
        row('Contenuto', `${countQuestions()} domande in ${form.sections.length} sezioni, circa ${form.minutes} minuti; si può compilare in più volte`)
      ),
      el('ol', { class: 'q-toc', 'aria-label': 'Sezioni' },
        form.sections.map((s, i) => el('li', {}, el('span', { class: 'q-toc__n', text: `${i + 1}` }), el('span', { text: s.title })))),
      el('div', { class: 'q-intro' }, form.intro.map((p) => el('p', { text: p }))),
      form.ai && form.ai.text ? el('div', { class: 'q-ainote' },
        form.ai.title ? el('p', { class: 'q-ainote__t', text: form.ai.title }) : null,
        el('p', { text: form.ai.text })) : null,
      el('div', { class: 'q-who' },
        el('label', { for: 'q-who', text: 'Chi sta compilando?' }),
        who,
        el('p', { id: 'q-who-help', text: 'Nome e ruolo. Resta accanto a ogni salvataggio nel registro delle modifiche, così sappiamo chi ha scritto cosa.' })
      ),
      el('div', { class: 'q-nav q-nav--start' }, el('a', { class: 'btn q-nav__next', id: 'q-begin', href: `#${steps[1].id}` }))
    );
    ui.app.append(steps[0].node);

    form.sections.forEach((s, i) => {
      steps[i + 1].node = section(s, i + 1);
      ui.app.append(steps[i + 1].node);
    });
    steps[steps.length - 1].node = ending();
    ui.app.append(steps[steps.length - 1].node, progressBar());
  }

  const countQuestions = () => form.sections.reduce((n, s) => n + s.questions.length, 0);

  // in fondo a ogni sezione: indietro, e avanti con il titolo della sezione dopo
  function stepNav(i) {
    const prev = steps[i - 1];
    const next = steps[i + 1];
    return el('div', { class: 'q-nav' },
      el('a', { class: 'btn btn--ghost', href: `#${prev.id}`, 'aria-label': `Indietro: ${prev.title}` },
        el('span', { class: 'arr arr--left', 'aria-hidden': 'true', text: '←' }), 'Indietro'),
      el('a', { class: 'btn q-nav__next', href: `#${next.id}`, 'aria-label': next.n ? `Avanti: sezione ${next.n}, ${next.title}` : 'Avanti: invio del questionario' },
        el('span', { text: 'Avanti' }), el('span', { class: 'q-nav__to', text: next.n ? `${next.n}. ${next.title}` : 'Invio' }),
        el('span', { class: 'arr arr--right', 'aria-hidden': 'true', text: '→' }))
    );
  }

  // la barra fissa in basso: una tacca numerata per sezione che si riempie con le risposte
  const sizer = 'ResizeObserver' in window
    ? new ResizeObserver(([e]) => doc.documentElement.style.setProperty('--bar', `${Math.ceil(e.target.getBoundingClientRect().height)}px`))
    : null;

  function progressBar() {
    const bar = el('nav', { class: 'q-bar', 'aria-label': 'Avanzamento del questionario' },
      el('div', { class: 'q-bar__in wrap' },
        el('p', { class: 'q-bar__pct mono' }, el('b', { id: 'q-pct', text: '0%' }), ' completato', el('span', { class: 'q-bar__where', id: 'q-where' })),
        el('a', { class: 'q-bar__step', 'data-go': 'prev' }, el('span', { 'aria-hidden': 'true', text: '←' })),
        el('ol', { class: 'q-bar__track' }, steps.slice(1).map((s) => el('li', {},
          el('a', { class: 'q-seg', href: `#${s.id}`, 'data-step': s.id, 'data-sec': s.sec || null },
            el('span', { class: 'q-seg__n', 'aria-hidden': 'true', text: s.n ? `${s.n}` : 'Invio' }), el('span', { class: 'q-seg__bar', 'aria-hidden': 'true' }))))),
        el('a', { class: 'q-bar__step', 'data-go': 'next' }, el('span', { 'aria-hidden': 'true', text: '→' }))
      )
    );
    if (sizer) { sizer.disconnect(); sizer.observe(bar); }
    return bar;
  }

  function row(label, value) {
    return el('div', {}, el('dt', { class: 'mono', text: label }), el('dd', { text: value }));
  }

  function section(s, i) {
    const list = el('div', {});
    s.questions.forEach((q, k) => list.append(question(q, s, `${i}.${k + 1}`)));
    return el('section', { class: 'qs q-step wrap', id: `sez-${s.id}`, 'aria-labelledby': `sez-${s.id}-t` },
      el('div', { class: 'qs__head' },
        el('span', { class: 'qs__n', 'aria-hidden': 'true', text: `${i}` }),
        el('h2', { class: 'qs__title', id: `sez-${s.id}-t`, tabindex: '-1', 'data-step-title': true, text: s.title }),
        el('p', { class: 'qs__count', 'data-count': s.id })
      ),
      s.lead ? el('p', { class: 'qs__lead', text: s.lead }) : null,
      s.offer ? offer(s.offer) : null,
      list,
      stepNav(i)
    );
  }

  // Sezione preventivo: testo fisso (riquadro del prezzo, obiettivi, condizioni) prima delle domande di conferma.
  function offer(o) {
    const m = o.summary;
    const rows = (list) => el('dl', { class: 'q-rows' }, list.map(([k, v]) =>
      el('div', {}, el('dt', { text: k }), el('dd', { class: /^(IBAN|BIC)$/.test(k) ? 'q-rows__code' : null, text: v }))));
    return el('div', { class: 'q-offer' },
      m ? el('div', { class: 'q-key' },
        el('p', { class: 'q-key__t', text: m.title }),
        el('p', { class: 'q-key__k', text: m.label }),
        el('p', { class: 'q-key__eur', text: m.price }),
        m.note ? el('p', { class: 'q-key__note', text: m.note }) : null,
        el('dl', { class: 'q-key__grid' }, (m.items || []).map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v }))))
      ) : null,
      (o.blocks || []).map((b) => el('div', { class: 'q-ob' },
        el('h3', { class: 'q-ob__t', text: b.title }),
        (b.text || []).map((p) => el('p', { text: p })),
        b.goals ? el('ol', { class: 'q-goals' }, b.goals.map((g) => el('li', {},
          el('strong', { text: g.title }),
          el('p', { text: g.text }),
          g.result ? el('p', { class: 'q-goals__ok' }, el('b', { text: 'Risultato. ' }), g.result) : null))) : null,
        b.rows ? rows(b.rows) : null,
        (b.after || []).map((p) => el('p', { text: p }))
      )),
      o.reply ? el('h3', { class: 'q-ob__t q-ob__t--reply', text: o.reply }) : null
    );
  }

  function question(q, s, n) {
    const id = `q-${q.id}`;
    const num = el('span', { class: 'qq__n', 'aria-hidden': 'true', text: n });
    const hintId = q.hint ? `${id}-hint` : null;
    const hint = q.hint ? el('p', { class: 'qq__hint', id: hintId, text: q.hint }) : null;
    const node = el('div', { class: 'qq', id: `d-${q.id}` });
    // etichetta «Bozza AI»: si vede solo mentre la domanda ha una risposta precompilata non ancora toccata
    const tag = () => (form.ai ? el('span', { class: 'qq__ai', text: 'Bozza AI' }) : null);
    let ctl;

    if (q.type === 'text' || q.type === 'textarea') {
      const field = q.type === 'text'
        ? el('input', { class: 'qin', id, type: 'text', 'data-key': q.id, 'aria-describedby': hintId })
        : el('textarea', { class: 'qin', id, rows: '4', 'data-key': q.id, 'aria-describedby': hintId });
      field.value = values[q.id] || '';
      ctl = el('div', { class: 'qq__ctl' }, field, q.type === 'textarea' ? el('div', { class: 'qq__print', 'data-print': q.id, 'aria-hidden': 'true' }) : null);
      // niente append(null): scriverebbe «null» nella pagina quando la domanda non ha una nota
      node.append(el('div', { class: 'qq__head' }, num, el('label', { class: 'qq__label', for: id, text: q.label }), tag()), ...[hint, ctl].filter(Boolean));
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
        el('legend', { class: 'qq__head' }, num, el('span', { class: 'qq__label', text: q.label }), tag()), hint, ctl));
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
        el('legend', { class: 'qq__head' }, num, el('span', { class: 'qq__label', text: q.label }), tag()), hint, ctl));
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

    // riepilogo: quante risposte per sezione, con il link per tornarci
    const recap = el('ol', { class: 'q-recap', 'aria-label': 'Risposte per sezione' },
      form.sections.map((s, i) => el('li', {},
        el('a', { href: `#sez-${s.id}` }, el('span', { class: 'q-recap__n', text: `${i + 1}` }), el('span', { text: s.title }), el('small', { 'data-count': s.id, 'data-fmt': 'short' })))));

    return el('section', { class: 'q-end q-step wrap', id: 'fine', 'aria-labelledby': 'q-end-t' },
      el('div', { class: 'qs__head' },
        el('h2', { class: 'qs__title', id: 'q-end-t', tabindex: '-1', 'data-step-title': true, text: 'Invio' })
      ),
      el('p', { class: 'qs__lead', text: 'Le risposte date, sezione per sezione. Toccate una sezione per tornarci.' }),
      recap,
      el('p', { class: 'q-end__lead', text: 'Quando avete finito, premete «Ho finito». Le risposte restano modificabili e ogni cambiamento successivo resta nel registro. Poi ci sentiamo per lo studio preliminare.' }),
      done,
      el('div', { class: 'q-actions' }, finish, print, out),
      log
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
    for (const { sec, node, keys } of questions) {
      const ok = keys.some((k) => filled(values[k]));
      node.toggleAttribute('data-done', ok);
      node.toggleAttribute('data-ai', keys.some(isAi));
      bySec[sec.id] = bySec[sec.id] || { n: 0, done: 0 };
      bySec[sec.id].n += 1;
      if (ok) bySec[sec.id].done += 1;
      total += 1;
      if (ok) done += 1;
    }
    // le risposte ancora uguali alla bozza dell'AI restano in blu: campi, gruppi di scelte, copia per la stampa
    if (form.ai) {
      for (const f of ui.app.querySelectorAll('input[data-key]:not([data-kind]), textarea[data-key]')) f.toggleAttribute('data-ai', isAi(f.dataset.key));
      for (const c of ui.app.querySelectorAll('.chips')) {
        const i = c.querySelector('input[data-key]');
        if (i) c.toggleAttribute('data-ai', isAi(i.dataset.key));
      }
      for (const d of ui.app.querySelectorAll('[data-print]')) d.toggleAttribute('data-ai', isAi(d.dataset.print));
    }
    for (const c of ui.app.querySelectorAll('[data-count]')) {
      const s = bySec[c.dataset.count];
      if (!s) continue;
      c.textContent = c.dataset.fmt === 'short' ? `${s.done} di ${s.n}` : `${s.done} di ${s.n} con risposta`;
      c.toggleAttribute('data-full', s.done === s.n);
      if (c.dataset.fmt === 'short') c.parentElement.toggleAttribute('data-full', s.done === s.n);
    }

    // barra in basso: ogni tacca si riempie con le risposte della sua sezione
    for (const a of ui.app.querySelectorAll('.q-seg')) {
      const step = steps[stepIndex(a.dataset.step)];
      const s = bySec[a.dataset.sec];
      const fill = s ? s.done / s.n : meta.submittedAt ? 1 : 0;
      a.style.setProperty('--fill', fill.toFixed(3));
      a.toggleAttribute('data-full', fill === 1);
      a.setAttribute('aria-label', s
        ? `Sezione ${step.n}, ${step.title}: ${s.done} di ${s.n} risposte`
        : `Invio${meta.submittedAt ? ': questionario segnato come completo' : ''}`);
    }
    const pct = total ? Math.round((done / total) * 100) : 0;
    const pctNode = $('#q-pct');
    if (pctNode) pctNode.textContent = `${pct}%`;

    // il bottone della presentazione porta alla prima sezione ancora da completare
    const begin = $('#q-begin');
    if (begin) {
      const open = steps.find((st) => st.sec && bySec[st.sec] && bySec[st.sec].done < bySec[st.sec].n);
      const to = open || steps[steps.length - 1];
      const verb = !done ? 'Inizia' : open ? 'Riprendi' : 'Vai all’invio';
      begin.href = `#${to.id}`;
      begin.setAttribute('aria-label', to.n ? `${verb}: sezione ${to.n}, ${to.title}` : verb);
      begin.textContent = '';
      begin.append(el('span', { text: verb }));
      if (to.n) begin.append(el('span', { class: 'q-nav__to', text: `${to.n}. ${to.title}` }));
      begin.append(el('span', { class: 'arr arr--right', 'aria-hidden': 'true', text: '→' }));
    }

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
  window.addEventListener('hashchange', () => { if (form && !ui.app.hidden) show(location.hash.slice(1)); });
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
