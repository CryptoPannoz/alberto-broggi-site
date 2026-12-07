/* Preventivi privati dei clienti (bebroggi.it/<codice>/).
   La pagina pubblica mostra solo l'accesso. Con la password giusta il Worker
   (workers/preventivi.js) restituisce il testo del preventivo; si firma qui sotto, con il mouse,
   con il dito o scrivendo il nome. Il Worker registra la firma con l'impronta del testo e manda
   le email (una ad Alberto, una al cliente). Se il preventivo elenca i firmatari, si sceglie uno di loro;
   le sezioni secondarie del testo sono a tendina (details.pv-fold) e si aprono da sole in stampa. */
(() => {
  'use strict';

  let API = 'https://bebroggi-preventivi.bebroggi.workers.dev/api';
  const doc = document;
  const $ = (s, r = doc) => r.querySelector(s);

  let slug = doc.body.dataset.doc;
  // in anteprima locale: ?doc=prova per un altro preventivo, ?api=http://localhost:8787/api per il Worker locale
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    const qs = new URLSearchParams(location.search);
    if (/^[a-z0-9-]{3,40}$/.test(qs.get('doc') || '')) slug = qs.get('doc');
    if (/^http:\/\/(localhost|127\.0\.0\.1):\d+\/api$/.test(qs.get('api') || '')) API = qs.get('api');
  }

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* memoria non disponibile */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* idem */ } }
  };
  const K = { token: `pv:${slug}:token` };

  const ui = {
    gate: $('#gate'), app: $('#app'), gateForm: $('#gate-form'), pw: $('#gate-pw'), eye: $('#gate-eye'),
    gateErr: $('#gate-err'), go: $('#gate-go'), tag: $('#pv-tag'), state: $('#pv-state'), stateText: $('#pv-state-text'),
    out: $('#pv-logout'), body: $('#pv-doc'),
    form: $('#pv-form'), per: $('#pv-per'), nome: $('#pv-nome'), ruolo: $('#pv-ruolo'),
    nomeBox: $('#pv-nome-box'), chiBox: $('#pv-chi-box'), chi: $('#pv-chi'), sign: $('#firma'),
    bar: $('#pv-bar'), barCode: $('#pv-bar-code'), barWhen: $('#pv-bar-when'), barGo: $('#pv-bar-go'),
    canvas: $('#pv-canvas'), hint: $('#pv-hint'), drawBtn: $('#pv-mode-draw'), typeBtn: $('#pv-mode-type'), clear: $('#pv-clear'),
    consenso: $('#pv-consenso'), consensoText: $('#pv-consenso-text'), send: $('#pv-go'), sendErr: $('#pv-send-err'),
    expired: $('#pv-expired'), done: $('#pv-done'), doneTitle: $('#pv-done-title'), doneImg: $('#pv-done-img'),
    doneAudit: $('#pv-done-audit'), doneMail: $('#pv-done-mail'), print: $('#pv-print'),
    dialog: $('#pv-confirm'), dialogText: $('#pv-confirm-text'), dialogImg: $('#pv-confirm-img')
  };
  const err = {
    nome: $('#pv-nome-err'), ruolo: $('#pv-ruolo-err'), chi: $('#pv-chi-err'),
    pad: $('#pv-pad-err'), consenso: $('#pv-consenso-err')
  };

  let token = store.get(K.token);
  let data = null; // { doc, firma }
  const fmt = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
  const fmtDay = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' });
  const fmtShort = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', timeZone: 'Europe/Rome' });
  const giorno = (ymd) => new Date(`${ymd}T12:00:00`);
  const punto = (t) => (/[.!?]$/.test(t) ? t : `${t}.`); // «a r.l.» non prende un secondo punto
  const elenco = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} e ${a[a.length - 1]}`);
  const firmatari = () => (data && Array.isArray(data.doc.firmatari) ? data.doc.firmatari : []);
  const serveNome = () => (firmatari().length ? 'Scegliete prima chi firma: la firma riprende il suo nome.' : 'Scrivete prima nome e cognome: la firma li riprende.');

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
    let body = null;
    try { body = await res.json(); } catch { /* risposta vuota */ }
    return { ok: res.ok, status: res.status, data: body };
  }

  /* ─── Accesso ─── */

  function showGate(message) {
    ui.app.hidden = true;
    barra();
    ui.gate.hidden = false;
    ui.out.hidden = true;
    ui.state.hidden = true;
    ui.gateErr.textContent = message || '';
    if (message) ui.pw.setAttribute('aria-invalid', 'true');
    else ui.pw.removeAttribute('aria-invalid');
  }

  ui.eye.addEventListener('click', () => {
    const show = ui.pw.type === 'password';
    ui.pw.type = show ? 'text' : 'password';
    ui.eye.textContent = show ? 'Nascondi' : 'Mostra';
    ui.eye.setAttribute('aria-pressed', String(show));
  });

  ui.gateForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = ui.pw.value;
    if (!password.trim()) {
      showGate('Scrivete la password che vi ho mandato.');
      ui.pw.focus();
      return;
    }
    ui.go.setAttribute('aria-busy', 'true');
    ui.go.disabled = true;
    let r = null;
    try {
      token = null;
      r = await api('/login', { method: 'POST', body: JSON.stringify({ doc: slug, password }) });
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
    showGate(!r ? 'Connessione non riuscita. Controllate la rete e riprovate.'
      : r.status === 401 ? 'Password non corretta. Controllatela e riprovate.'
      : r.status === 429 ? 'Troppi tentativi. Riprovate tra un’ora, oppure scrivete ad Alberto.'
      : 'Questa proposta non è disponibile. Scrivete ad Alberto Broggi.');
    ui.pw.focus();
  });

  ui.out.addEventListener('click', () => {
    token = null;
    store.del(K.token);
    showGate('');
    ui.pw.focus();
  });

  /* ─── Preventivo ─── */

  function start(payload, fromLogin) {
    data = payload;
    const d = data.doc;
    doc.title = `${d.codice} ${d.rev} · Proposta riservata — Alberto Broggi`;
    ui.tag.textContent = `Proposta ${d.codice} · ${d.rev}`;
    ui.body.innerHTML = d.html; // testo scritto da Alberto, caricato da lui nel Worker
    // tabelle che su telefono vanno a righe: ogni cella prende l'etichetta della sua colonna
    for (const t of ui.body.querySelectorAll('.pv-table--stack')) {
      const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
      for (const tr of t.querySelectorAll('tbody tr')) {
        let i = 0;
        for (const td of tr.children) { if (!td.hasAttribute('data-l')) td.setAttribute('data-l', heads[i] || ''); i += td.colSpan || 1; }
      }
    }
    ui.gate.hidden = true;
    ui.app.hidden = false;
    ui.out.hidden = false;
    ui.state.hidden = false;
    if (data.firma) showDone(data.firma, false);
    else if (d.scaduto) showExpired();
    else showForm();
    osserva();
    if (fromLogin) {
      window.scrollTo(0, 0);
      ui.body.focus({ preventScroll: true });
    }
  }

  function setState(state, text) {
    ui.state.dataset.state = state;
    ui.stateText.textContent = text;
  }

  function showExpired() {
    ui.form.hidden = true;
    ui.done.hidden = true;
    ui.expired.hidden = false;
    setState('error', 'Scaduto');
    cta();
  }

  function showForm() {
    const d = data.doc;
    ui.form.hidden = false;
    ui.done.hidden = true;
    ui.expired.hidden = true;
    setState('dirty', d.valido_fino ? `Da firmare entro il ${fmtShort.format(giorno(d.valido_fino))}` : 'Da firmare');
    const chi = firmatari();
    ui.per.textContent = !d.firma_per ? ''
      : chi.length > 1 ? `Basta la firma di uno tra ${elenco(chi)}, per conto di ${punto(d.firma_per)}`
      : `Si firma per conto di ${punto(d.firma_per)}`;
    ui.consensoText.textContent = punto(`Ho letto la proposta ${d.codice} ${d.rev} e la accetto${d.firma_per ? ` per conto di ${d.firma_per}` : ''}`);
    // firmatari elencati nel preventivo: si sceglie chi firma, il nome non si scrive
    ui.chi.replaceChildren();
    ui.chiBox.hidden = !chi.length;
    ui.nomeBox.hidden = Boolean(chi.length);
    if (chi.length) ui.nome.value = '';
    chi.forEach((nome, i) => {
      ui.chi.append(el('label', { class: 'chip' },
        el('input', { type: 'radio', name: 'chi', value: nome, id: `pv-chi-${i}` }),
        el('span', { text: nome })));
    });
    pad.resize();
    cta();
  }

  function auditRows(f) {
    const d = data.doc;
    return [
      ['Firmato da', `${f.nome}, ${f.ruolo}`],
      ['Per conto di', d.firma_per || '—'],
      ['Data e ora', `${fmt.format(new Date(f.at))}`],
      ['Documento', `${d.codice} · ${d.rev}`],
      ['Impronta del testo', `SHA-256 ${f.hash}`]
    ];
  }

  function showDone(f, justSigned) {
    ui.form.hidden = true;
    ui.expired.hidden = true;
    ui.done.hidden = false;
    setState('saved', `Firmato il ${fmtShort.format(new Date(f.at))}`);
    ui.doneTitle.textContent = justSigned ? 'Firmato. Grazie.' : 'Firmato';
    ui.doneImg.src = f.png;
    ui.doneImg.alt = `Firma di ${f.nome}`;
    ui.doneAudit.replaceChildren(...auditRows(f).map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v }))));
    ui.doneMail.textContent = f.mail && f.mail.io && f.mail.cliente
      ? 'La copia firmata è partita per email, a voi e ad Alberto.'
      : 'La firma è registrata. La copia per email parte a breve.';
    cta();
    if (justSigned) ui.done.focus();
  }

  ui.print.addEventListener('click', () => window.print());

  // in stampa (e nel PDF) le sezioni a tendina escono aperte
  let chiuse = [];
  window.addEventListener('beforeprint', () => {
    chiuse = [...ui.body.querySelectorAll('details:not([open])')];
    for (const d of chiuse) d.open = true;
  });
  window.addEventListener('afterprint', () => {
    for (const d of chiuse) d.open = false;
    chiuse = [];
  });

  /* ─── Verso la firma: tasto nel riquadro in alto e barra in fondo allo schermo ─── */

  const calmo = window.matchMedia('(prefers-reduced-motion: reduce)');
  const vista = { passato: false, firma: false };
  let io = null;

  function vaiAllaFirma(e) {
    e.preventDefault();
    ui.sign.scrollIntoView({ behavior: calmo.matches ? 'auto' : 'smooth', block: 'start' });
    ui.sign.focus({ preventScroll: true });
  }
  ui.barGo.addEventListener('click', vaiAllaFirma);

  // la barra compare solo mentre si legge: riquadro in alto già passato, firma non ancora in vista
  function barra() {
    const firmando = Boolean(data) && !ui.app.hidden && !ui.form.hidden;
    doc.documentElement.classList.toggle('pv-bar-on', firmando);
    ui.bar.classList.toggle('is-on', firmando && vista.passato && !vista.firma);
  }

  // nel riquadro «La proposta in sintesi»: il tasto per firmare, o per vedere la firma
  function cta() {
    const d = data.doc;
    const entro = d.valido_fino ? `Da firmare entro il ${fmtDay.format(giorno(d.valido_fino))}` : 'Da firmare';
    ui.barCode.textContent = `Proposta ${d.codice} · ${d.rev}`;
    ui.barWhen.textContent = entro;
    const key = ui.body.querySelector('.pv-key');
    if (key) {
      const old = key.querySelector('.pv-key__cta');
      if (old) old.remove();
      const f = data.firma;
      if (f || !d.scaduto) {
        const go = el('a', { class: f ? 'btn btn--ghost' : 'btn', href: '#firma', text: f ? 'Vedi la firma' : 'Firma per accettazione' });
        go.addEventListener('click', vaiAllaFirma);
        key.append(el('p', { class: 'pv-key__cta' }, go, el('span', { text: f ? `Firmata il ${fmtDay.format(new Date(f.at))}` : entro })));
      }
    }
    barra();
  }

  function osserva() {
    if (io) io.disconnect();
    vista.passato = false;
    vista.firma = false;
    if (!('IntersectionObserver' in window)) { barra(); return; }
    const top = ui.body.querySelector('.pv-key') || ui.body.querySelector('.pv-head') || ui.body.firstElementChild;
    io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (en.target === ui.sign) vista.firma = en.isIntersecting;
        else vista.passato = !en.isIntersecting && en.boundingClientRect.top < 0;
      }
      barra();
    });
    if (top) io.observe(top);
    io.observe(ui.sign);
  }

  /* ─── Spazio per la firma ─── */

  const pad = (() => {
    const cv = ui.canvas;
    const ctx = cv.getContext('2d');
    const INK = '#0e1a2b';
    let mode = 'draw';
    let strokes = []; // tratti: punti in frazioni del riquadro { x, y, p }
    let cur = null;
    let w = 0;
    let h = 0;

    function resize() {
      const r = cv.getBoundingClientRect();
      if (!r.width) return;
      const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      w = r.width;
      h = r.height;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      redraw();
    }

    function paintStrokes(c, W, H) {
      c.strokeStyle = INK;
      c.fillStyle = INK;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      const base = Math.max(1.6, W / 260);
      for (const s of strokes) {
        if (s.length === 1) {
          c.beginPath();
          c.arc(s[0].x * W, s[0].y * H, base * .6, 0, Math.PI * 2);
          c.fill();
          continue;
        }
        for (let i = 1; i < s.length; i++) {
          const a = s[i - 1];
          const b = s[i];
          const m0 = i > 1 ? { x: (s[i - 2].x + a.x) / 2, y: (s[i - 2].y + a.y) / 2 } : a;
          const m1 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          c.lineWidth = base * (.75 + (b.p ?? .5) * .7);
          c.beginPath();
          c.moveTo(m0.x * W, m0.y * H);
          c.quadraticCurveTo(a.x * W, a.y * H, m1.x * W, m1.y * H);
          c.stroke();
        }
        const l = s[s.length - 1];
        const p = s[s.length - 2];
        c.beginPath();
        c.moveTo(((p.x + l.x) / 2) * W, ((p.y + l.y) / 2) * H);
        c.lineTo(l.x * W, l.y * H);
        c.stroke();
      }
    }

    function paintName(c, W, H) {
      const name = ui.nome.value.replace(/\s+/g, ' ').trim();
      if (!name) return;
      let size = H * .5;
      c.font = `500 ${size}px Caveat, "Segoe Script", "Bradley Hand", cursive`;
      const max = W * .88;
      const tw = c.measureText(name).width;
      if (tw > max) {
        size *= max / tw;
        c.font = `500 ${size}px Caveat, "Segoe Script", "Bradley Hand", cursive`;
      }
      c.fillStyle = INK;
      c.textBaseline = 'alphabetic';
      c.fillText(name, W * .06, H * .7);
    }

    function paint(c, W, H) {
      if (mode === 'draw') paintStrokes(c, W, H);
      else paintName(c, W, H);
    }

    function redraw() {
      ctx.clearRect(0, 0, w, h);
      paint(ctx, w, h);
      ui.hint.hidden = !isEmpty() || mode === 'type';
      ui.clear.disabled = mode === 'type' || !strokes.length;
    }

    function point(e) {
      const r = cv.getBoundingClientRect();
      const p = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : .5;
      return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), p };
    }

    cv.addEventListener('pointerdown', (e) => {
      if (mode !== 'draw' || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      cv.setPointerCapture(e.pointerId);
      cur = [point(e)];
      strokes.push(cur);
      err.pad.textContent = '';
      redraw();
    });
    cv.addEventListener('pointermove', (e) => {
      if (!cur) return;
      e.preventDefault();
      const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
      for (const ev of (evs.length ? evs : [e])) cur.push(point(ev));
      redraw();
    });
    const end = () => { cur = null; redraw(); };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('lostpointercapture', end);

    function setMode(m) {
      mode = m;
      ui.drawBtn.setAttribute('aria-pressed', String(m === 'draw'));
      ui.typeBtn.setAttribute('aria-pressed', String(m === 'type'));
      cv.style.cursor = m === 'draw' ? 'crosshair' : 'default';
      cv.setAttribute('aria-label', m === 'draw'
        ? 'Spazio per la firma: disegnate con il mouse, con il dito o con la penna'
        : `Firma scritta: ${ui.nome.value.trim() || 'manca il nome di chi firma'}`);
      err.pad.textContent = '';
      if (m === 'type' && !ui.nome.value.trim()) err.pad.textContent = serveNome();
      redraw();
    }

    ui.drawBtn.addEventListener('click', () => setMode('draw'));
    ui.typeBtn.addEventListener('click', () => {
      setMode('type');
      if (doc.fonts && doc.fonts.load) doc.fonts.load('500 40px Caveat').then(redraw, () => {});
    });
    ui.clear.addEventListener('click', () => { strokes = []; redraw(); });
    ui.nome.addEventListener('input', () => { if (mode === 'type') { err.pad.textContent = ''; redraw(); } });

    function isEmpty() {
      if (mode === 'type') return ui.nome.value.trim().length < 3;
      let n = 0;
      let minX = 1, maxX = 0, minY = 1, maxY = 0;
      for (const s of strokes) for (const p of s) {
        n++;
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      }
      return n < 8 || ((maxX - minX) * w < 30 && (maxY - minY) * h < 30);
    }

    function png() {
      const out = doc.createElement('canvas');
      out.width = 1000; // stesse proporzioni del riquadro (5:2, in preventivo.css)
      out.height = 400;
      paint(out.getContext('2d'), 1000, 400);
      return out.toDataURL('image/png');
    }

    if ('ResizeObserver' in window) new ResizeObserver(() => resize()).observe(cv);
    window.addEventListener('resize', resize);
    return { resize, isEmpty, png, mode: () => (mode === 'type' ? 'scritta' : 'disegnata') };
  })();

  /* ─── Invio ─── */

  function check() {
    const d = data.doc;
    const nome = ui.nome.value.replace(/\s+/g, ' ').trim();
    const ruolo = ui.ruolo.value.replace(/\s+/g, ' ').trim();
    const chi = firmatari();
    const bad = [];
    const mark = (input, box, msg) => {
      box.textContent = msg || '';
      if (input) {
        if (msg) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      }
      if (msg) bad.push(input || box);
    };
    if (chi.length) mark(ui.chi.querySelector('input'), err.chi, chi.includes(nome) ? '' : 'Scegliete chi firma.');
    else mark(ui.nome, err.nome, nome.length < 3 ? 'Scrivete nome e cognome.' : '');
    mark(ui.ruolo, err.ruolo, ruolo.length < 2 ? 'Scrivete il ruolo, es. legale rappresentante.' : '');
    mark(null, err.pad, pad.isEmpty() ? (pad.mode() === 'scritta' ? serveNome() : 'Manca la firma: disegnatela nel riquadro.') : '');
    mark(ui.consenso, err.consenso, ui.consenso.checked ? '' : 'Spuntate la casella per accettare.');
    if (bad.length) {
      const first = bad[0];
      if (first === err.pad) ui.canvas.scrollIntoView({ block: 'center' });
      else first.focus();
      return null;
    }
    return { nome, ruolo };
  }

  // l'errore di un campo sparisce appena lo si corregge
  const pulisci = (input, box) => () => { box.textContent = ''; if (input) input.removeAttribute('aria-invalid'); };
  ui.nome.addEventListener('input', pulisci(ui.nome, err.nome));
  ui.ruolo.addEventListener('input', pulisci(ui.ruolo, err.ruolo));
  ui.chi.addEventListener('change', (e) => {
    ui.nome.value = e.target.value; // la firma scritta riprende il nome scelto
    ui.chi.querySelectorAll('input').forEach((i) => i.removeAttribute('aria-invalid'));
    err.chi.textContent = '';
    ui.nome.dispatchEvent(new Event('input'));
  });
  ui.consenso.addEventListener('change', pulisci(ui.consenso, err.consenso));

  ui.form.addEventListener('submit', (e) => {
    e.preventDefault();
    ui.sendErr.textContent = '';
    const v = check();
    if (!v) return;
    const d = data.doc;
    const png = pad.png();
    ui.dialogText.textContent = punto(`Firmate ${d.codice} ${d.rev} come ${v.nome}, ${v.ruolo}${d.firma_per ? `, per conto di ${d.firma_per}` : ''}`);
    ui.dialogImg.src = png;
    ui.dialog.returnValue = '';
    ui.dialog.onclose = () => { if (ui.dialog.returnValue === 'si') send(v, png); };
    ui.dialog.showModal();
    $('#pv-confirm-yes').focus();
  });

  async function send(v, png) {
    ui.send.setAttribute('aria-busy', 'true');
    ui.send.disabled = true;
    setState('saving', 'Invio della firma…');
    let r = null;
    try {
      r = await api(`/docs/${slug}/firma`, {
        method: 'POST',
        body: JSON.stringify({ ...v, consenso: true, hash: data.doc.hash, png, modo: pad.mode() })
      });
    } catch { r = null; }
    ui.send.removeAttribute('aria-busy');
    ui.send.disabled = false;
    if (r && r.ok) {
      data.firma = r.data.firma;
      showDone(data.firma, true);
      return;
    }
    if (r && r.status === 409 && r.data && r.data.firma) {
      data.firma = r.data.firma;
      showDone(data.firma, false);
      return;
    }
    if (r && r.status === 401) {
      token = null;
      store.del(K.token);
      showGate('La sessione è scaduta: rientrate con la password. La firma non è partita.');
      return;
    }
    if (r && r.status === 410) { showExpired(); return; }
    setState('error', 'Firma non inviata');
    ui.sendErr.textContent = !r ? 'Connessione non riuscita: la firma non è partita. Controllate la rete e riprovate.'
      : r.status === 409 ? 'La proposta è stata aggiornata mentre la leggevate: ricaricate la pagina e rileggetela prima di firmare.'
      : 'Qualcosa non ha funzionato: la firma non è partita. Riprovate, oppure scrivete ad Alberto.';
  }

  /* ─── Avvio ─── */

  (async () => {
    if (!token) { showGate(''); return; }
    let r = null;
    try { r = await api(`/docs/${slug}`); } catch { r = null; }
    if (r && r.ok) { start(r.data, false); return; }
    if (r && r.status === 401) { token = null; store.del(K.token); }
    showGate(r ? '' : 'Connessione non riuscita. Controllate la rete e riprovate.');
  })();
})();
