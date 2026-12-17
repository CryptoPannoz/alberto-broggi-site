/* CRM review di Noura, lo schermo della sala: dentro bebroggi.it/noura/, dopo la password (presentazione.js).
   Si apre dal menu («CRM review») e chiede al Worker ogni 2,5 secondi risposte, analisi e voti.
   Un pulsante solo porta avanti l'incontro: apri la raccolta → chiudi → analizza con l'IA → apri il voto → chiudi.
   Le schede 1-4 (o i tasti 1-4) cambiano quello che si vede. Le risposte si mostrano mescolate colonna per colonna,
   così non si leggono in fila quelle di una stessa persona. */
(() => {
  'use strict';

  const d = document;
  const $ = (s) => d.querySelector(s);
  const sala = $('#cr-sala');
  if (!sala) return;

  let API = 'https://bebroggi-preventivi.bebroggi.workers.dev/api';
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    const qa = new URLSearchParams(location.search).get('api') || '';
    if (/^http:\/\/(localhost|127\.0\.0\.1):\d+\/api$/.test(qa)) API = qa;
  }
  const KEY = `pr:${d.body.dataset.doc}:token`;
  const token = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

  const OGNI = 2500;
  const MINUTI = 10;
  const COLONNE = [
    ['funziona', 'Funziona'],
    ['migliorare', 'Da migliorare'],
    ['serve', 'Serve'],
    ['commento', 'Commenti']
  ];
  const TEMI = [
    ['funziona', 'Funziona'],
    ['migliorare', 'Da migliorare'],
    ['serve', 'Serve'],
    ['liberi', 'Commenti']
  ];

  const ui = {
    viste: [...sala.querySelectorAll('[data-vista]')],
    tabs: [...sala.querySelectorAll('[data-tab]')],
    n: $('#cs-n'), l: $('#cs-l'), tempo: $('#cs-tempo'), tempoL: $('#cs-tempo-l'),
    risposte: $('#cs-risposte'), analisi: $('#cs-analisi'), voto: $('#cs-voto'),
    stato: $('#cs-stato'), azione: $('#cs-azione'), rifai: $('#cs-rifai'), nuova: $('#cs-nuova'),
    full: $('#cs-full'), menu: $('#cs-menu')
  };

  let dati = null;
  let firma = '';
  let vista = 'entrate';
  let giro = null;
  let lavoro = false;     // una richiesta della sala in corso
  let analizzando = 0;    // ora d'inizio dell'analisi in corso
  let erroreIA = '';

  async function api(path, opts = {}) {
    const res = await fetch(API + path, {
      ...opts,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
      cache: 'no-store'
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      chiudi();
      d.dispatchEvent(new CustomEvent('pr:esci'));
    }
    return { ok: res.ok, status: res.status, data };
  }

  /* ─── Apertura e giro ─── */

  function apri() {
    sala.hidden = false;
    firma = '';
    leggi();
    clearInterval(giro);
    giro = setInterval(() => { if (!d.hidden) leggi(); }, OGNI);
    ui.azione.focus({ preventScroll: true, focusVisible: false });
  }

  function chiudi() {
    clearInterval(giro);
    giro = null;
    sala.hidden = true;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  }

  d.addEventListener('pr:apri-sala', apri);
  d.addEventListener('pr:chiudi-sala', chiudi);

  async function leggi() {
    try {
      const r = await api('/crm/sala');
      if (!r.ok) return;
      const f = JSON.stringify(r.data);
      dati = r.data;
      if (f !== firma) {
        firma = f;
        disegna();
      }
    } catch {
      ui.stato.textContent = 'Connessione assente';
    }
  }

  /* ─── Tempo (10 minuti per scrivere): solo sullo schermo ─── */

  let tempo = { resta: MINUTI * 60, fine: 0, va: false };
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  function tic() {
    if (tempo.va) tempo.resta = Math.max(0, Math.round((tempo.fine - Date.now()) / 1000));
    if (tempo.va && tempo.resta === 0) tempo.va = false;
    ui.tempo.textContent = mmss(tempo.resta);
    ui.tempoL.textContent = tempo.resta === 0 ? 'tempo finito' : (tempo.va ? 'per scrivere' : 'in pausa: toccate per partire');
  }
  function parti() { tempo = { resta: tempo.resta || MINUTI * 60, fine: Date.now() + (tempo.resta || MINUTI * 60) * 1000, va: true }; tic(); }
  function pausa() { tic(); tempo.va = false; tic(); }
  ui.tempo.addEventListener('click', () => (tempo.va ? pausa() : parti()));
  setInterval(tic, 500);
  tic();

  /* ─── Disegno ─── */

  function el(tag, testo, cls) {
    const e = d.createElement(tag);
    if (testo !== undefined && testo !== null) e.textContent = testo;
    if (cls) e.className = cls;
    return e;
  }

  // Ordine mescolato ma fisso (dipende dal testo), così non salta a ogni aggiornamento.
  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  function mostraVista(v) {
    vista = v;
    for (const s of ui.viste) s.hidden = s.dataset.vista !== v;
    for (const t of ui.tabs) t.setAttribute('aria-pressed', String(t.dataset.tab === v));
  }

  const FASE = {
    attesa: 'Raccolta chiusa',
    scrivere: 'Raccolta aperta',
    schermo: 'Raccolta chiusa',
    votare: 'Voto aperto',
    recap: 'Voto chiuso: i telefoni mostrano il recap'
  };

  function disegna() {
    if (!dati) return;
    const n = dati.risposte.length;
    ui.n.textContent = String(n);
    ui.l.textContent = n === 1 ? 'risposta' : 'risposte';
    const votanti = dati.voti.votanti;
    ui.stato.textContent = `${FASE[dati.fase] || ''} · ${n} ${n === 1 ? 'risposta' : 'risposte'}${dati.fase === 'votare' || dati.fase === 'recap' ? ` · ${votanti} ${votanti === 1 ? 'ha votato' : 'hanno votato'}` : ''}`;
    disegnaAzione();
    disegnaRisposte();
    disegnaAnalisi();
    disegnaVoto();
  }

  function disegnaAzione() {
    const f = dati.fase;
    const a = dati.analisi;
    let testo = '';
    if (analizzando) testo = 'Claude sta leggendo…';
    else if (f === 'attesa') testo = 'Apri la raccolta';
    else if (f === 'scrivere') testo = 'Chiudi la raccolta';
    else if (f === 'schermo') testo = a ? 'Apri il voto' : 'Analizza con l’IA';
    else if (f === 'votare') testo = 'Chiudi il voto';
    else testo = 'Riapri il voto';
    ui.azione.textContent = testo;
    ui.azione.disabled = Boolean(analizzando) || lavoro || (f === 'schermo' && !a && !dati.risposte.length);
    ui.rifai.hidden = !(f === 'schermo' && a && !analizzando);
  }

  function disegnaRisposte() {
    const cols = COLONNE.map(([k, titolo], i) => {
      const testi = dati.risposte.map((r) => r[k]).filter((t) => t && t.trim().length >= 2);
      testi.sort((x, y) => hash(x) - hash(y));
      const col = el('div', undefined, 'cs-col');
      const h = el('h3');
      h.append(el('b', String(i + 1)), el('span', String(testi.length)));
      h.insertBefore(d.createTextNode(titolo), h.lastChild);
      col.append(h, ...testi.map((t) => el('p', t)));
      return col;
    });
    const testa = [el('h2', 'Le vostre risposte', 'cs-titolo')];
    if (!dati.risposte.length) testa.push(el('p', 'Ancora nessuna risposta.', 'cs-vuoto'));
    const griglia = el('div', undefined, 'cs-colonne');
    griglia.append(...cols);
    ui.risposte.replaceChildren(...testa, griglia);
  }

  function disegnaAnalisi() {
    const a = dati.analisi;
    const out = [el('h2', 'Cosa dicono le risposte', 'cs-titolo')];
    if (analizzando) {
      out.push(el('p', `Claude sta leggendo ${dati.risposte.length} risposte e le raggruppa per temi…`, 'cs-vuoto'));
      const sec = el('p', '', 'cs-firma');
      sec.id = 'cs-secondi';
      out.push(sec);
      return ui.analisi.replaceChildren(...out);
    }
    if (erroreIA) out.push(el('p', erroreIA, 'cs-errore'));
    if (!a) {
      out.push(el('p', dati.risposte.length ? 'Quando la raccolta è chiusa: «Analizza con l’IA».' : 'Ancora nessuna risposta da leggere.', 'cs-vuoto'));
      return ui.analisi.replaceChildren(...out);
    }
    out.push(el('p', a.sintesi, 'cs-sintesi'));
    const griglia = el('div', undefined, 'cs-colonne');
    griglia.append(...TEMI.map(([k, titolo], i) => {
      const col = el('div', undefined, 'cs-col');
      const h = el('h3');
      h.append(el('b', String(i + 1)), d.createTextNode(titolo));
      col.append(h);
      for (const t of a[k] || []) {
        const r = el('div', undefined, 'cs-tema');
        const testo = el('div');
        testo.append(el('strong', t.tema));
        if (t.citazione) testo.append(el('q', t.citazione));
        r.append(el('b', String(t.quanti)), testo);
        col.append(r);
      }
      return col;
    }));
    out.push(griglia, el('p', `Raggruppate da ${nomeModello(a.modello)} su ${a.lette} risposte anonime. I numeri dicono in quante risposte compare il tema.`, 'cs-firma'));
    ui.analisi.replaceChildren(...out);
  }

  function nomeModello(m) {
    const x = String(m || '').match(/^claude-([a-z]+)-(\d+)(?:-(\d+))?/);
    if (!x) return 'Claude';
    return `Claude ${x[1][0].toUpperCase()}${x[1].slice(1)} ${x[2]}${x[3] ? `.${x[3]}` : ''}`;
  }

  function disegnaVoto() {
    const a = dati.analisi;
    const out = [el('h2', 'Le cose da fare per prime', 'cs-titolo')];
    if (!a) {
      out.push(el('p', 'Le proposte arrivano dall’analisi delle risposte.', 'cs-vuoto'));
      return ui.voto.replaceChildren(...out);
    }
    const conta = dati.voti.conta;
    const votanti = dati.voti.votanti;
    const chiuso = dati.fase === 'recap';
    out.push(el('p', dati.fase === 'votare'
      ? `Sceglietene fino a tre dal telefono · ${votanti} ${votanti === 1 ? 'ha votato' : 'hanno votato'}`
      : chiuso ? `Voto chiuso · ${votanti} ${votanti === 1 ? 'ha votato' : 'hanno votato'}` : 'Proposte nate dalle vostre risposte. Il voto si apre dal telefono.', 'cs-sotto'));
    const max = Math.max(1, ...Object.values(conta));
    let prop = a.proposte.map((p, i) => ({ ...p, n: i + 1, v: conta[i + 1] || 0 }));
    if (chiuso) prop = prop.sort((x, y) => y.v - x.v || x.n - y.n);
    const soglia = chiuso && prop.length ? prop[Math.min(2, prop.length - 1)].v : Infinity;
    const ol = el('ol', undefined, 'cs-proposte');
    for (const p of prop) {
      const li = el('li', undefined, `cs-proposta${chiuso && p.v > 0 && p.v >= soglia ? ' cs-prima' : ''}`);
      const mezzo = el('div');
      mezzo.append(el('strong', p.titolo), el('small', p.perche));
      const barra = el('div', undefined, 'cs-barra');
      const i = el('i');
      i.style.width = `${(p.v / max) * 100}%`;
      barra.append(i);
      mezzo.append(barra);
      li.append(el('b', String(p.n)), mezzo, el('em', String(p.v)));
      ol.append(li);
    }
    out.push(ol);
    ui.voto.replaceChildren(...out);
  }

  /* ─── Comandi ─── */

  async function fase(f) {
    lavoro = true;
    disegnaAzione();
    try {
      await api('/crm/sala/fase', { method: 'POST', body: JSON.stringify({ fase: f }) });
    } finally {
      lavoro = false;
    }
    await leggi();
    disegnaAzione();
  }

  const ERRORI_IA = {
    manca_chiave: 'Manca la chiave dell’IA sul Worker (ANTHROPIC_API_KEY).',
    chiave_non_valida: 'La chiave dell’IA non è valida.',
    occupato: 'L’IA è occupata: riprovate tra un minuto.',
    nessuna_risposta: 'Non ci sono risposte da leggere.',
    ia_formato: 'L’IA ha risposto in un formato inatteso: riprovate.',
    ia_incompleta: 'L’IA non ha completato la risposta: riprovate.'
  };

  async function analizza() {
    analizzando = Date.now();
    erroreIA = '';
    mostraVista('analisi');
    disegna();
    const sec = setInterval(() => {
      const e = $('#cs-secondi');
      if (e) e.textContent = `${Math.round((Date.now() - analizzando) / 1000)} secondi`;
    }, 1000);
    try {
      const r = await api('/crm/sala/analizza', { method: 'POST', body: '{}' });
      if (!r.ok) erroreIA = ERRORI_IA[r.data.error] || 'L’analisi non è riuscita: riprovate.';
    } catch {
      erroreIA = 'Connessione assente durante l’analisi: riprovate.';
    }
    clearInterval(sec);
    analizzando = 0;
    firma = '';
    await leggi();
    disegna();
  }

  ui.azione.addEventListener('click', async () => {
    if (!dati || analizzando || lavoro) return;
    const f = dati.fase;
    if (f === 'attesa') {
      await fase('scrivere');
      mostraVista('entrate');
      tempo = { resta: MINUTI * 60, fine: 0, va: false };
      parti();
    } else if (f === 'scrivere') {
      pausa();
      await fase('schermo');
      mostraVista('risposte');
    } else if (f === 'schermo') {
      if (dati.analisi) {
        await fase('votare');
        mostraVista('voto');
      } else {
        await analizza();
      }
    } else if (f === 'votare') {
      await fase('recap');
      mostraVista('voto');
    } else {
      await fase('votare');
      mostraVista('voto');
    }
  });

  ui.rifai.addEventListener('click', () => {
    if (!analizzando && confirm('Rifare l’analisi? Quella di adesso viene sostituita.')) analizza();
  });

  ui.nuova.addEventListener('click', async () => {
    if (!confirm('Aprire una sessione nuova? Le risposte di adesso restano salvate, ma lo schermo e i telefoni ripartono da zero.')) return;
    lavoro = true;
    try {
      await api('/crm/sala/fase', { method: 'POST', body: JSON.stringify({ nuova: true }) });
    } finally {
      lavoro = false;
    }
    erroreIA = '';
    tempo = { resta: MINUTI * 60, fine: 0, va: false };
    tic();
    mostraVista('entrate');
    firma = '';
    leggi();
  });

  for (const t of ui.tabs) t.addEventListener('click', () => mostraVista(t.dataset.tab));

  const fsOk = Boolean(d.documentElement.requestFullscreen || d.documentElement.webkitRequestFullscreen);
  ui.full.hidden = !fsOk;
  function schermoIntero() {
    if (!fsOk) return;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else (sala.requestFullscreen || sala.webkitRequestFullscreen).call(sala);
  }
  const fsCambiato = () => ui.full.setAttribute('aria-pressed', String(Boolean(d.fullscreenElement || d.webkitFullscreenElement)));
  d.addEventListener('fullscreenchange', fsCambiato);
  d.addEventListener('webkitfullscreenchange', fsCambiato);
  ui.full.addEventListener('click', schermoIntero);

  ui.menu.addEventListener('click', () => {
    chiudi();
    d.dispatchEvent(new CustomEvent('pr:menu'));
  });

  d.addEventListener('keydown', (e) => {
    if (sala.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest('input, textarea, select')) return;
    const viste = { 1: 'entrate', 2: 'risposte', 3: 'analisi', 4: 'voto' };
    if (viste[e.key]) { e.preventDefault(); mostraVista(viste[e.key]); }
    else if (e.key === 'f' || e.key === 'F') schermoIntero();
  });

  mostraVista('entrate');
})();
