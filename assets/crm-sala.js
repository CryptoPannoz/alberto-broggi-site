/* CRM review di Noura, lo schermo della sala: dentro bebroggi.it/noura/, dopo la password (presentazione.js).
   Si apre dal menu («CRM review») e chiede al Worker ogni 2,5 secondi risposte, analisi e voti.
   Le risposte arrivano da subito (chi scansiona il QR scrive); un pulsante solo porta avanti l'incontro: analizza con
   l'IA → apri il voto. Il voto si chiude da solo quando ha votato ogni telefono che ha scritto (o con «Chiudi il voto»).
   Le schede 1-5 (o i tasti 1-5): entrate, risposte, sintesi con la nuvola di parole, colonne, voto. Le risposte si
   mostrano mescolate colonna per colonna, così non si leggono in fila quelle di una stessa persona.
   «Sessioni» apre l'archivio: niente si cancella, ogni sessione (anche di prova) si riapre in sola lettura e si scarica. */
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
  // Le quattro colonne: [chiave dell'analisi, titolo, parti (campo della risposta, chiave dei temi, titolo della parte)]
  const COLONNE = [
    ['lavoro', 'Funziona e non funziona', [['funziona', 'funziona', 'Funziona'], ['non_funziona', 'non_funziona', 'Non funziona']]],
    ['cambiare', 'Aggiungere e togliere', [['aggiungere', 'aggiungere', 'Da aggiungere'], ['togliere', 'togliere', 'Da togliere']]],
    ['programmi', 'Programmi', [['programmi', 'come', 'Come li fanno oggi'], ['serve', 'serve', 'Per lasciare Numbers']]],
    ['studio', 'Commenti liberi', [['commento', 'temi', '']]]
  ];
  const VISTE = { 1: 'entrate', 2: 'risposte', 3: 'sintesi', 4: 'colonne', 5: 'voto' };

  const ui = {
    viste: [...sala.querySelectorAll('[data-vista]')],
    tabs: [...sala.querySelectorAll('[data-tab]')],
    n: $('#cs-n'), l: $('#cs-l'), prova: $('#cs-prova'),
    risposte: $('#cs-risposte'), sintesi: $('#cs-sintesi'), colonne: $('#cs-colonne'), voto: $('#cs-voto'),
    stato: $('#cs-stato'), azione: $('#cs-azione'), grande: $('#cs-grande'), rifai: $('#cs-rifai'), sessioni: $('#cs-sessioni'),
    full: $('#cs-full'), menu: $('#cs-menu'),
    dialogo: $('#cs-dialogo'), dialogoX: $('#cs-dialogo-x'), elenco: $('#cs-elenco'),
    simula: $('#cs-simula'),
    carica: $('#cs-carica'), caricaT: $('#cs-carica-t'), caricaB: $('#cs-carica-b'), caricaS: $('#cs-carica-s')
  };

  let dati = null;
  let firma = '';
  let vista = 'entrate';
  let giro = null;
  let lavoro = false;     // una richiesta della sala in corso
  let analizzando = 0;    // ora d'inizio dell'analisi in corso
  let erroreIA = '';
  let archivio = null;    // numero della sessione dell'archivio aperta in sola lettura, o null
  const simulato = new Set(); // «sessione:fase» già simulati da questo schermo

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
    if (ui.dialogo.open) ui.dialogo.close();
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  }

  d.addEventListener('pr:apri-sala', apri);
  d.addEventListener('pr:chiudi-sala', chiudi);

  async function leggi() {
    try {
      const r = await api(archivio ? `/crm/sala/sessione/${archivio}` : '/crm/sala');
      if (!r.ok) {
        if (archivio && r.status === 404) { archivio = null; firma = ''; }
        return;
      }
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
  // Le risposte sono elenchi in Markdown («- frase» per riga): sullo schermo ogni punto è una riga, mescolato con i
  // punti degli altri. Le risposte di prima, a testo libero, valgono un punto per riga.
  const puntiDi = (t) => String(t || '').split('\n').map((r) => r.replace(/^\s*[-*•]\s+/, '').trim()).filter((r) => r.length >= 2);
  const testiDi = (campo) => dati.risposte.flatMap((r) => puntiDi(r[campo])).sort((x, y) => hash(x) - hash(y));

  function mostraVista(v) {
    vista = v;
    for (const s of ui.viste) s.hidden = s.dataset.vista !== v;
    for (const t of ui.tabs) t.setAttribute('aria-pressed', String(t.dataset.tab === v));
  }

  const FASE = {
    scrivere: 'Si scrive',
    votare: 'Voto aperto',
    recap: 'Voto chiuso'
  };

  const quando = (iso) => {
    const t = new Date(iso);
    if (!iso || Number.isNaN(t.getTime())) return '';
    return t.toLocaleString('it-IT', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  const plur = (n, uno, tanti) => `${n} ${n === 1 ? uno : tanti}`;

  function disegna() {
    if (!dati) return;
    const n = dati.risposte.length;
    ui.n.textContent = String(n);
    ui.l.textContent = n === 1 ? 'risposta' : 'risposte';
    ui.prova.hidden = !dati.prova;
    const pezzi = [];
    if (dati.prova) pezzi.push('Prova');
    pezzi.push(archivio ? `Sessione ${dati.sessione}, archivio` : (FASE[dati.fase] || ''));
    ui.stato.textContent = pezzi.join(' · ');
    sala.classList.toggle('cs--archivio', Boolean(archivio));
    disegnaAzione();
    disegnaRisposte();
    disegnaSintesi();
    disegnaColonne();
    disegnaVoto();
  }

  // «Simula» solo nelle sessioni di prova: 5 trainer finti scrivono, poi votano.
  function disegnaSimula() {
    const f = dati.fase;
    const puo = f === 'scrivere' || (f === 'votare' && dati.analisi);
    ui.simula.hidden = !(dati.prova && !archivio && !analizzando && puo && !simulato.has(`${dati.sessione}:${f}`));
    ui.simula.textContent = f === 'votare' ? 'Simula 5 voti' : 'Simula 5 trainer';
  }

  function disegnaAzione() {
    disegnaSimula();
    if (archivio) {
      ui.azione.textContent = 'Torna alla sessione in corso';
      ui.azione.disabled = false;
      ui.rifai.hidden = true;
      ui.grande.hidden = true;
      return;
    }
    const f = dati.fase;
    const a = dati.analisi;
    let testo = '';
    if (analizzando) testo = 'Claude sta leggendo…';
    else if (f === 'scrivere') testo = a ? 'Apri il voto' : 'Analizza con l’IA';
    else if (f === 'votare') testo = 'Chiudi il voto';
    else testo = 'Riapri il voto';
    ui.azione.textContent = testo;
    ui.azione.disabled = Boolean(analizzando) || lavoro || (f === 'scrivere' && !a && !dati.risposte.length);
    // Risposte arrivate dopo l'analisi: «Analizza di nuovo» dice quante sono.
    const nuove = a ? dati.risposte.length - a.lette : 0;
    ui.rifai.textContent = nuove > 0 ? `Analizza di nuovo (${plur(nuove, 'nuova', 'nuove')})` : 'Analizza di nuovo';
    ui.rifai.hidden = !(f === 'scrivere' && a && !analizzando);
    // Lo stesso pulsante, grande, sotto il contatore delle risposte: quello che si preme in sala.
    ui.grande.textContent = testo;
    ui.grande.disabled = ui.azione.disabled;
    ui.grande.hidden = f !== 'scrivere';
  }

  function disegnaRisposte() {
    const testa = [];
    if (!dati.risposte.length) testa.push(el('p', 'Ancora nessuna risposta.', 'cs-vuoto'));
    const griglia = el('div', undefined, 'cs-colonne');
    griglia.append(...COLONNE.map(([, titolo, parti], i) => {
      const col = el('div', undefined, 'cs-col');
      const tutte = parti.map(([campo, , sotto]) => [sotto, testiDi(campo)]);
      const h = el('h3');
      h.append(el('b', String(i + 1)), d.createTextNode(titolo), el('span', String(tutte.reduce((s, [, t]) => s + t.length, 0))));
      col.append(h);
      for (const [sotto, testi] of tutte) {
        if (sotto) col.append(el('h4', `${sotto} · ${testi.length}`));
        col.append(...testi.map((t) => el('p', t)));
      }
      return col;
    }));
    ui.risposte.replaceChildren(...testa, griglia);
  }

  // La nuvola di parole: le più nominate al centro, la grandezza dice in quante risposte compaiono.
  function nuvola(parole) {
    const ord = [...(parole || [])].filter((p) => p && p.parola).sort((a, b) => b.quanti - a.quanti || a.parola.localeCompare(b.parola)).slice(0, 32);
    if (!ord.length) return null;
    const ul = el('ul', undefined, 'cs-nuvola');
    ul.setAttribute('aria-label', 'Nuvola di parole: la grandezza dice in quante risposte compaiono');
    const max = ord[0].quanti || 1;
    const centro = [];
    ord.forEach((p, i) => (i % 2 ? centro.push(p) : centro.unshift(p)));
    for (const p of centro) {
      const r = p.quanti / max;
      const li = el('li', p.parola, r >= 0.6 ? 'forte' : (r <= 0.25 ? 'lieve' : ''));
      li.style.fontSize = `${(1.15 + Math.sqrt(r) * 2.75).toFixed(2)}em`;
      li.append(el('span', `, ${p.quanti}`, 'cs-nascosto'));
      ul.append(li);
    }
    return ul;
  }

  function firmaIA(a) {
    return el('p', `${nomeModello(a.modello)} · ${plur(a.lette, 'risposta', 'risposte')}`, 'cs-firma');
  }

  function senzaAnalisi(out, dove) {
    if (analizzando) {
      out.push(el('p', 'Claude sta leggendo…', 'cs-vuoto'));
      return dove.replaceChildren(...out);
    }
    if (erroreIA) out.push(el('p', erroreIA, 'cs-errore'));
    if (!dati.chiave && !archivio && !erroreIA) out.push(el('p', 'Manca la chiave dell’IA.', 'cs-errore'));
    const testo = dati.risposte.length ? 'Non ancora analizzate.' : 'Ancora nessuna risposta.';
    out.push(el('p', testo, 'cs-vuoto'));
    return dove.replaceChildren(...out);
  }

  function disegnaSintesi() {
    const a = dati.analisi;
    const out = [];
    if (!a || analizzando) return senzaAnalisi(out, ui.sintesi);
    if (erroreIA) out.push(el('p', erroreIA, 'cs-errore'));
    out.push(el('p', a.sintesi, 'cs-sintesi'));
    const n = nuvola(a.parole);
    if (n) out.push(n);
    out.push(firmaIA(a));
    ui.sintesi.replaceChildren(...out);
  }

  function disegnaColonne() {
    const a = dati.analisi;
    const out = [];
    if (!a || analizzando) return senzaAnalisi(out, ui.colonne);
    const griglia = el('div', undefined, 'cs-colonne');
    griglia.append(...COLONNE.map(([k, titolo, parti], i) => {
      const c = a[k] || {};
      const col = el('div', undefined, 'cs-col');
      const h = el('h3');
      h.append(el('b', String(i + 1)), d.createTextNode(titolo));
      col.append(h);
      for (const [, tk, sotto] of parti) {
        const temi = c[tk] || [];
        if (sotto) col.append(el('h4', sotto));
        if (!temi.length) col.append(el('p', '—', 'cs-col__vuoto'));
        for (const t of temi) {
          const r = el('div', undefined, 'cs-tema');
          r.append(el('b', String(t.quanti)), el('strong', t.tema));
          col.append(r);
        }
      }
      return col;
    }));
    out.push(griglia);
    ui.colonne.replaceChildren(...out);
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
      out.push(el('p', 'Ancora nessuna proposta.', 'cs-vuoto'));
      return ui.voto.replaceChildren(...out);
    }
    const v = dati.voti;
    const conta = v.conta;
    const chiuso = dati.fase === 'recap' || dati.fase === 'archivio';
    let sotto = '';
    if (dati.fase === 'votare') {
      sotto = v.partecipanti
        ? `Fino a tre dal telefono · ${v.partecipantiVotanti} di ${v.partecipanti} hanno votato`
        : `Fino a tre dal telefono · ${plur(v.votanti, 'voto', 'voti')}`;
    } else if (chiuso) {
      sotto = `${v.votanti} ${v.votanti === 1 ? 'ha votato' : 'hanno votato'}`;
    }
    if (sotto) out.push(el('p', sotto, 'cs-sotto'));
    const max = Math.max(1, ...Object.values(conta));
    let prop = a.proposte.map((p, i) => ({ ...p, n: i + 1, v: conta[i + 1] || 0 }));
    if (chiuso) prop = prop.sort((x, y) => y.v - x.v || x.n - y.n);
    const ol = el('ol', undefined, 'cs-proposte');
    for (const p of prop) {
      const li = el('li', undefined, 'cs-proposta');
      const mezzo = el('div');
      mezzo.append(el('strong', p.titolo));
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
    manca_chiave: 'Manca la chiave dell’IA.',
    chiave_non_valida: 'Chiave dell’IA non valida.',
    occupato: 'IA occupata: riprova tra un minuto.',
    nessuna_risposta: 'Nessuna risposta da leggere.',
    ia_formato: 'Risposta dell’IA non valida: riprova.',
    ia_incompleta: 'Risposta dell’IA incompleta: riprova.'
  };

  // La schermata di caricamento: la barra è una stima (Claude non dice a che punto è), sale svelta e poi rallenta
  // verso il 95%; arriva in fondo solo quando l'analisi è pronta.
  const ATTESA_TIPICA = 45; // secondi
  function avanzaCarica() {
    const t = (Date.now() - analizzando) / 1000;
    ui.caricaB.style.width = `${(95 * (1 - Math.exp(-t / (ATTESA_TIPICA / 2)))).toFixed(1)}%`;
    ui.caricaS.textContent = `${Math.round(t)} s`;
  }

  async function analizza() {
    analizzando = Date.now();
    erroreIA = '';
    mostraVista('sintesi');
    disegna();
    ui.caricaT.textContent = `Claude sta leggendo ${plur(dati.risposte.length, 'risposta', 'risposte')}`;
    ui.caricaB.style.width = '0%';
    ui.carica.hidden = false;
    avanzaCarica();
    const passo = setInterval(avanzaCarica, 200);
    let ok = false;
    try {
      const r = await api('/crm/sala/analizza', { method: 'POST', body: '{}' });
      ok = r.ok;
      if (!r.ok) erroreIA = ERRORI_IA[r.data.error] || 'Analisi non riuscita: riprova.';
    } catch {
      erroreIA = 'Connessione assente: riprova.';
    }
    clearInterval(passo);
    if (ok) {
      ui.caricaB.style.width = '100%';
      await new Promise((r) => setTimeout(r, 500));
    }
    ui.carica.hidden = true;
    analizzando = 0;
    firma = '';
    await leggi();
    disegna();
  }

  ui.grande.addEventListener('click', () => ui.azione.click());

  ui.azione.addEventListener('click', async () => {
    if (archivio) return tornaInCorso();
    if (!dati || analizzando || lavoro) return;
    const f = dati.fase;
    if (f === 'scrivere') {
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
    if (!analizzando && confirm('Rifare l’analisi? Quella di adesso resta nell’archivio.')) analizza();
  });

  ui.simula.addEventListener('click', async () => {
    if (!dati || lavoro || analizzando) return;
    const k = `${dati.sessione}:${dati.fase}`;
    lavoro = true;
    ui.simula.disabled = true;
    try {
      const r = await api('/crm/sala/simula', { method: 'POST', body: '{}' });
      if (r.ok || r.data.error === 'gia_simulato') simulato.add(k);
    } catch { /* riprova */ }
    lavoro = false;
    ui.simula.disabled = false;
    firma = '';
    await leggi();
    disegnaAzione();
  });

  for (const t of ui.tabs) t.addEventListener('click', () => mostraVista(t.dataset.tab));

  /* ─── Archivio delle sessioni ─── */

  function tornaInCorso() {
    archivio = null;
    firma = '';
    erroreIA = '';
    leggi();
  }

  async function apriArchivio() {
    ui.elenco.replaceChildren(el('li', 'Un attimo…', 'cs-elenco__vuoto'));
    if (!ui.dialogo.open) ui.dialogo.showModal();
    const r = await api('/crm/sala/sessioni').catch(() => null);
    if (!r || !r.ok) {
      ui.elenco.replaceChildren(el('li', 'Sessioni non disponibili: riprova.', 'cs-elenco__vuoto'));
      return;
    }
    const { attuale, sessioni } = r.data;
    ui.elenco.replaceChildren(...sessioni.map((s) => {
      const li = el('li');
      const testo = el('div');
      testo.append(el('strong', `Sessione ${s.id}${s.prova ? ' · prova' : ''}${s.id === attuale ? ' · in corso' : ''}`));
      testo.append(el('span', [quando(s.creata), plur(s.risposte, 'risposta', 'risposte'), s.analisi ? 'analizzata' : '', s.voti ? plur(s.voti, 'voto', 'voti') : ''].filter(Boolean).join(' · ')));
      const apriB = el('button', s.id === attuale ? 'Mostra' : 'Apri', 'cs-tasto');
      apriB.type = 'button';
      apriB.addEventListener('click', () => {
        ui.dialogo.close();
        archivio = s.id === attuale ? null : s.id;
        firma = '';
        erroreIA = '';
        mostraVista(s.analisi ? 'sintesi' : 'risposte');
        leggi();
      });
      const scaricaB = el('button', 'Scarica', 'cs-tasto');
      scaricaB.type = 'button';
      scaricaB.addEventListener('click', () => scarica(s.id, scaricaB));
      li.append(testo, apriB, scaricaB);
      return li;
    }));
  }

  ui.sessioni.addEventListener('click', apriArchivio);
  ui.dialogoX.addEventListener('click', () => ui.dialogo.close());
  ui.dialogo.addEventListener('click', (e) => { if (e.target === ui.dialogo) ui.dialogo.close(); });

  for (const b of ui.dialogo.querySelectorAll('[data-nuova]')) {
    b.addEventListener('click', async () => {
      const prova = b.dataset.nuova === 'prova';
      if (!confirm(`Aprire una sessione nuova${prova ? ' di prova' : ''}? Quella di adesso resta nell’archivio.`)) return;
      lavoro = true;
      try {
        await api('/crm/sala/fase', { method: 'POST', body: JSON.stringify({ nuova: true, prova }) });
      } finally {
        lavoro = false;
      }
      ui.dialogo.close();
      archivio = null;
      erroreIA = '';
      mostraVista('entrate');
      firma = '';
      leggi();
    });
  }

  // Scarica una sessione come testo (Markdown): risposte per colonna (mescolate, come sullo schermo), analisi e voti.
  async function scarica(n, bottone) {
    bottone.disabled = true;
    try {
      const r = await api(`/crm/sala/sessione/${n}`);
      if (!r.ok) throw new Error('lettura');
      const s = r.data;
      const righe = [`# CRM review di Noura, sessione ${s.sessione}${s.prova ? ' (prova)' : ''}`, ''];
      righe.push(`Aperta il ${quando(s.creata) || '?'} · ${plur(s.risposte.length, 'risposta', 'risposte')} · ${plur(s.voti.votanti, 'voto', 'voti')}`, '');
      const a = s.analisi;
      if (a) {
        righe.push(`## Sintesi (${nomeModello(a.modello)}, ${plur(a.lette, 'risposta letta', 'risposte lette')})`, '', a.sintesi, '');
        if (a.parole.length) righe.push(`Parole: ${[...a.parole].sort((x, y) => y.quanti - x.quanti).map((p) => `${p.parola} (${p.quanti})`).join(', ')}`, '');
        righe.push('## Le cose da fare, con i voti', '');
        a.proposte.forEach((p, i) => righe.push(`${i + 1}. ${p.titolo} — ${plur(s.voti.conta[i + 1] || 0, 'voto', 'voti')}. ${p.perche}`));
        righe.push('');
        COLONNE.forEach(([k, titolo, parti], i) => {
          const c = a[k] || {};
          righe.push(`## ${i + 1}. ${titolo}`, '');
          if (c.sintesi) righe.push(c.sintesi, '');
          for (const [, tk, sotto] of parti) {
            if (sotto) righe.push(`### ${sotto}`, '');
            for (const t of c[tk] || []) righe.push(`- ${t.tema} (${t.quanti})${t.citazione ? ` «${t.citazione}»` : ''}`);
            righe.push('');
          }
        });
      }
      righe.push('## Le risposte, colonna per colonna', '');
      const prima = dati;
      dati = s;
      COLONNE.forEach(([, titolo, parti], i) => {
        for (const [campo, , sotto] of parti) {
          righe.push(`### ${i + 1}. ${titolo}${sotto ? `: ${sotto}` : ''}`, '');
          for (const t of testiDi(campo)) righe.push(`- ${t}`);
          righe.push('');
        }
      });
      dati = prima;
      const blob = new Blob([righe.join('\n')], { type: 'text/markdown;charset=utf-8' });
      const link = el('a');
      link.href = URL.createObjectURL(blob);
      link.download = `crm-review-noura-sessione-${s.sessione}${s.prova ? '-prova' : ''}.md`;
      d.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    } catch {
      alert('Download non riuscito: riprova.');
    }
    bottone.disabled = false;
  }

  /* ─── Schermo intero, menu, tasti ─── */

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
    if (sala.hidden || ui.dialogo.open || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest('input, textarea, select')) return;
    if (VISTE[e.key]) { e.preventDefault(); mostraVista(VISTE[e.key]); }
    else if (e.key === 'f' || e.key === 'F') schermoIntero();
  });

  mostraVista('entrate');
})();
