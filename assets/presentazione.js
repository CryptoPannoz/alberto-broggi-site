/* Presentazioni private (bebroggi.it/<slug>/, es. /noura/).
   Le slide non stanno nella pagina: arrivano dal Worker dei preventivi (workers/preventivi.js,
   chiave doc:<slug> nel KV) solo con la password, come il testo di un preventivo. Il documento nel KV
   ha valido_fino nel passato, così il Worker non accetta firme. La pagina mostra una slide alla volta,
   scalata sullo schermo: frecce o tocco per sfogliare, il dito di lato, N per le note di chi parla,
   F per lo schermo intero. Ogni <section> dell'HTML è una slide; il suo <aside> sono le note.
   Se la pagina ha un menu (#pr-hub, come /noura/), dopo la password si apre il menu: 1 le slide,
   2 la CRM review (crm-sala.js, che parla con questo script con gli eventi pr:apri-sala, pr:chiudi-sala,
   pr:menu e pr:esci). Indirizzi: #3 apre la terza slide, #sala lo schermo della CRM review. */
(() => {
  'use strict';

  let API = 'https://bebroggi-preventivi.bebroggi.workers.dev/api';
  const d = document;
  const $ = (s) => d.querySelector(s);
  const W = 1920;
  const H = 1080;

  let slug = d.body.dataset.doc;
  // in anteprima locale: ?doc=<slug> per un altro documento, ?api=http://localhost:8787/api per il Worker locale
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
  const KEY = `pr:${slug}:token`;

  const ui = {
    gate: $('#gate'), form: $('#gate-form'), pw: $('#gate-pw'), eye: $('#gate-eye'), err: $('#gate-err'), go: $('#gate-go'),
    deck: $('#pr-deck'), stage: $('#pr-stage'), frame: $('#pr-frame'), notes: $('#pr-notes'), notesText: $('#pr-notes-text'),
    prev: $('#pr-prev'), next: $('#pr-next'), count: $('#pr-count'), notesBtn: $('#pr-notes-btn'), full: $('#pr-full'), out: $('#pr-out'),
    hub: $('#pr-hub'), hubOut: $('#pr-hub-out')
  };
  const titoloPagina = d.title;

  let token = store.get(KEY);
  let slides = []; // [{ el, notes }]
  let cur = 0;

  async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(API + path, { ...opts, headers });
    let body = null;
    try { body = await res.json(); } catch { /* risposta vuota */ }
    return { ok: res.ok, status: res.status, data: body };
  }

  const MSG = {
    wrong_password: 'Password sbagliata.',
    too_many: 'Troppi tentativi: riprovate tra un’ora.',
    not_found: 'Documento non trovato.'
  };
  const errore = (code) => MSG[code] || 'Non riesco ad aprire le slide: riprovate tra poco.';
  const RETE = 'Connessione assente: riprovate tra poco.';

  /* ─── Accesso ─── */

  function nascondiTutto() {
    ui.gate.hidden = true;
    ui.deck.hidden = true;
    if (ui.hub) ui.hub.hidden = true;
    d.dispatchEvent(new CustomEvent('pr:chiudi-sala'));
  }

  function mostraGate(msg) {
    nascondiTutto();
    ui.gate.hidden = false;
    ui.err.textContent = msg || '';
    ui.go.disabled = false;
    d.title = titoloPagina;
  }

  ui.eye.addEventListener('click', () => {
    const vedi = ui.pw.type === 'password';
    ui.pw.type = vedi ? 'text' : 'password';
    ui.eye.textContent = vedi ? 'Nascondi' : 'Mostra';
    ui.eye.setAttribute('aria-pressed', String(vedi));
  });

  ui.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!ui.pw.value.trim()) {
      ui.err.textContent = 'Scrivete la password.';
      ui.pw.focus();
      return;
    }
    ui.go.disabled = true;
    ui.err.textContent = '';
    try {
      const r = await api('/login', { method: 'POST', body: JSON.stringify({ doc: slug, password: ui.pw.value }) });
      if (r.ok && r.data && r.data.token) {
        token = r.data.token;
        store.set(KEY, token);
        ui.pw.value = '';
        monta(r.data.doc);
      } else {
        ui.err.textContent = errore(r.data && r.data.error);
        ui.pw.select();
      }
    } catch {
      ui.err.textContent = RETE;
    }
    ui.go.disabled = false;
  });

  async function avvia() {
    if (!token) return mostraGate();
    ui.gate.hidden = true;
    try {
      const r = await api(`/docs/${slug}`);
      if (r.ok && r.data) return monta(r.data.doc);
      if (r.status === 401) {
        store.del(KEY);
        token = null;
        return mostraGate();
      }
      mostraGate(errore(r.data && r.data.error));
    } catch {
      mostraGate(RETE);
    }
  }

  function esci() {
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    store.del(KEY);
    token = null;
    slides = [];
    ui.frame.replaceChildren();
    history.replaceState(null, '', location.pathname + location.search);
    mostraGate();
    ui.pw.focus();
  }

  // Con il menu, «Menu» nelle slide torna al menu; senza, «Esci» chiude.
  ui.out.addEventListener('click', () => {
    if (!ui.hub) return esci();
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    mostraHub();
  });
  if (ui.hubOut) ui.hubOut.addEventListener('click', esci);
  d.addEventListener('pr:esci', esci);
  d.addEventListener('pr:menu', () => mostraHub());

  /* ─── Menu ─── */

  function mostraHub() {
    nascondiTutto();
    ui.hub.hidden = false;
    history.replaceState(null, '', location.pathname + location.search);
    const primo = ui.hub.querySelector('[data-apri]');
    if (primo) primo.focus({ preventScroll: true, focusVisible: false });
  }

  function mostraDeck(i) {
    nascondiTutto();
    ui.deck.hidden = false;
    vai(i);
    adatta();
    ui.stage.focus({ preventScroll: true, focusVisible: false }); // le frecce funzionano subito, senza riquadro
  }

  function mostraSala() {
    nascondiTutto();
    history.replaceState(null, '', `${location.pathname}${location.search}#sala`);
    d.dispatchEvent(new CustomEvent('pr:apri-sala'));
  }

  function instrada() {
    if (!ui.hub) return mostraDeck(daHash());
    if (location.hash === '#sala') return mostraSala();
    if (/^#\d+$/.test(location.hash)) return mostraDeck(daHash());
    mostraHub();
  }

  if (ui.hub) {
    for (const b of ui.hub.querySelectorAll('[data-apri]')) {
      b.addEventListener('click', () => (b.dataset.apri === 'sala' ? mostraSala() : mostraDeck(cur)));
    }
  }

  /* ─── Slide ─── */

  function monta(doc) {
    const t = d.createElement('template');
    t.innerHTML = doc.html; // testo nostro, dal KV del Worker
    const sezioni = [...t.content.querySelectorAll('section')];
    slides = sezioni.map((s, i) => {
      const aside = s.querySelector('aside');
      const notes = aside ? aside.textContent.trim() : '';
      if (aside) aside.remove();
      s.classList.add('pr-slide');
      s.setAttribute('aria-roledescription', 'slide');
      s.setAttribute('aria-label', `${i + 1} di ${sezioni.length}`);
      s.hidden = true;
      return { el: s, notes };
    });
    ui.frame.replaceChildren(...slides.map((s) => s.el));
    if (doc.titolo) d.title = `${doc.titolo} — Alberto Broggi`;
    instrada();
  }

  const daHash = () => {
    const n = parseInt(location.hash.slice(1), 10);
    return Number.isFinite(n) ? n - 1 : 0;
  };

  function vai(i, storia = true) {
    if (!slides.length) return;
    cur = Math.max(0, Math.min(slides.length - 1, i));
    slides.forEach((s, k) => { s.el.hidden = k !== cur; });
    ui.count.textContent = `${cur + 1} / ${slides.length}`;
    ui.prev.disabled = cur === 0;
    ui.next.disabled = cur === slides.length - 1;
    ui.notesText.textContent = slides[cur].notes || 'Nessuna nota per questa slide.';
    ui.notes.scrollTop = 0;
    if (storia) history.replaceState(null, '', `#${cur + 1}`);
  }

  function adatta() {
    const r = ui.stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const s = Math.min(r.width / W, r.height / H);
    ui.frame.style.transform = `translate(${(r.width - W * s) / 2}px, ${(r.height - H * s) / 2}px) scale(${s})`;
  }
  new ResizeObserver(adatta).observe(ui.stage);

  function note() {
    const on = ui.notes.hidden;
    ui.notes.hidden = !on;
    ui.deck.classList.toggle('pr-con-note', on);
    ui.notesBtn.setAttribute('aria-pressed', String(on));
  }

  const fsOk = Boolean(d.documentElement.requestFullscreen || d.documentElement.webkitRequestFullscreen);
  ui.full.hidden = !fsOk;
  function schermo() {
    if (!fsOk) return;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else (ui.deck.requestFullscreen || ui.deck.webkitRequestFullscreen).call(ui.deck);
  }
  const fsCambiato = () => ui.full.setAttribute('aria-pressed', String(Boolean(d.fullscreenElement || d.webkitFullscreenElement)));
  d.addEventListener('fullscreenchange', fsCambiato);
  d.addEventListener('webkitfullscreenchange', fsCambiato);

  ui.prev.addEventListener('click', () => vai(cur - 1));
  ui.next.addEventListener('click', () => vai(cur + 1));
  ui.notesBtn.addEventListener('click', note);
  ui.full.addEventListener('click', schermo);
  addEventListener('hashchange', () => {
    if (!slides.length) return;
    if (!ui.deck.hidden && /^#\d+$/.test(location.hash)) vai(daHash(), false);
    else instrada();
  });

  d.addEventListener('keydown', (e) => {
    if (ui.deck.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest('input, textarea, select')) return;
    const suTasto = Boolean(e.target.closest('button'));
    const k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !suTasto)) { e.preventDefault(); vai(cur + 1); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); vai(cur - 1); }
    else if (k === 'Home') { e.preventDefault(); vai(0); }
    else if (k === 'End') { e.preventDefault(); vai(slides.length - 1); }
    else if (k === 'n' || k === 'N') note();
    else if (k === 'f' || k === 'F') schermo();
  });

  // Tocco: a sinistra indietro, altrove avanti; il dito di lato sfoglia.
  let p0 = null;
  ui.stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    p0 = { x: e.clientX, y: e.clientY };
  });
  ui.stage.addEventListener('pointerup', (e) => {
    if (!p0) return;
    const dx = e.clientX - p0.x;
    const dy = e.clientY - p0.y;
    p0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) return vai(cur + (dx < 0 ? 1 : -1));
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      const r = ui.stage.getBoundingClientRect();
      vai(cur + (e.clientX - r.left < r.width * 0.35 ? -1 : 1));
    }
  });
  ui.stage.addEventListener('pointercancel', () => { p0 = null; });

  avvia();
})();
