/* CRM review di Noura, la pagina dei trainer (bebroggi.it/crm/).
   La pagina chiede al Worker la fase ogni pochi secondi e mostra quello che serve: le quattro domande
   (le prime tre in due parti, aperte da subito fino al voto), il voto, il recap. Le risposte sono anonime: niente nomi, niente account.
   Le risposte sono elenchi di punti, restano sul telefono e si modificano fino al voto («Modifica le risposte»). Il numero a caso del telefono serve solo a non votare due volte
   e a chiudere il voto quando hanno votato tutti quelli che hanno scritto: non è legato alle risposte. */
(() => {
  'use strict';

  let API = 'https://bebroggi-preventivi.bebroggi.workers.dev/api';
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    const qa = new URLSearchParams(location.search).get('api') || '';
    if (/^http:\/\/(localhost|127\.0\.0\.1):\d+\/api$/.test(qa)) API = qa; // Worker locale
  }

  const d = document;
  const $ = (s) => d.querySelector(s);
  const CAMPI = ['funziona', 'non_funziona', 'aggiungere', 'togliere', 'programmi', 'serve', 'commento'];
  const MAX_SCELTE = 3;
  const OGNI = 4000;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* memoria non disponibile */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* idem */ } }
  };
  const json = (k) => { try { return JSON.parse(store.get(k) || 'null'); } catch { return null; } };

  const viste = ['carica', 'attesa', 'scrivi', 'inviato', 'schermo', 'vota', 'votato', 'recap'];
  const ui = Object.fromEntries(viste.map((v) => [v, $(`#v-${v}`)]));
  const rete = $('#cr-rete');
  const prova = $('#cr-prova');

  let stato = null;       // { fase, sessione, proposte?, recap?, voti? }
  let firma = '';         // per non ridisegnare se non cambia niente
  let ancora = false;     // «Modifica le risposte»
  let cambia = false;     // «Cambia il voto»
  let proposteFirma = '';

  const kBozza = () => `crm:bozza:${stato.sessione}`;
  const kInviate = () => `crm:inviate:${stato.sessione}`;
  const kVoto = () => `crm:voto:${stato.sessione}`;

  function dispositivo() {
    let id = store.get('crm:dispositivo');
    if (!id || !/^[a-z0-9]{12,40}$/.test(id)) {
      const a = new Uint8Array(16);
      crypto.getRandomValues(a);
      id = [...a].map((b) => (b % 36).toString(36)).join('');
      store.set('crm:dispositivo', id);
    }
    return id;
  }

  function mostra(v) {
    for (const k of viste) ui[k].hidden = k !== v;
  }

  /* ─── Lettura della fase ─── */

  async function leggi() {
    try {
      const res = await fetch(`${API}/crm/stato`, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const s = await res.json();
      rete.hidden = true;
      aggiorna(s);
    } catch {
      rete.hidden = false;
    }
  }

  function aggiorna(s) {
    const f = JSON.stringify(s);
    if (f === firma) return;
    const prima = stato;
    firma = f;
    stato = s;
    prova.hidden = !s.prova;
    if (!prima || prima.sessione !== s.sessione) { ancora = false; cambia = false; }
    disegna(prima);
  }

  function disegna(prima) {
    const fase = stato.fase;
    if (fase === 'scrivere') {
      const inviate = Number(store.get(kInviate()) || 0);
      if (inviate && !ancora) return mostra('inviato');
      if (ui.scrivi.hidden) riempiBozza();
      return mostra('scrivi');
    }
    if (fase === 'votare' && stato.proposte) {
      if (json(kVoto()) && !cambia) return mostra('votato');
      preparaVoto();
      return mostra('vota');
    }
    if (fase === 'recap' && stato.recap) {
      recap();
      return mostra('recap');
    }
    if (fase === 'schermo' || fase === 'votare' || fase === 'recap') {
      const b = json(kBozza());
      const scritto = b && b.punti && CAMPI.some((k) => (b.punti[k] || []).length);
      $('#schermo-bozza').hidden = !(prima && prima.fase === 'scrivere' && scritto && !store.get(kInviate()));
      return mostra('schermo');
    }
    mostra('attesa');
  }

  /* ─── Le quattro domande, a punti ─── */
  // Ogni campo è un elenco: una frase + Invio (o «Aggiungi») diventa un punto, e ogni punto si modifica o si toglie.
  // L'elenco resta sul telefono anche dopo «Fatto»: «Modifica le risposte» lo riapre, e il nuovo «Fatto» sostituisce
  // la risposta di prima sul server, che la riconosce dalla chiave a caso del telefono per quella sessione.
  // Al server va in Markdown: «- frase» per riga.

  let punti = {};   // campo → [frasi]
  const kChiave = () => `crm:chiave:${stato.sessione}`;
  const nuovo = (k) => $(`#f-${k}`);
  const pulisci = (t) => String(t || '').replace(/\s+/g, ' ').trim();

  function chiave() {
    let c = store.get(kChiave());
    if (!c || !/^[a-z0-9]{24,64}$/.test(c)) {
      const a = new Uint8Array(32);
      crypto.getRandomValues(a);
      c = [...a].map((b) => (b % 36).toString(36)).join('');
      store.set(kChiave(), c);
    }
    return c;
  }

  function salvaBozza() {
    if (!stato) return;
    store.set(kBozza(), JSON.stringify({ punti, nuovo: Object.fromEntries(CAMPI.map((k) => [k, nuovo(k).value])) }));
  }

  function adatta(t) {
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + 2}px`;
  }

  function riempiBozza() {
    const b = json(kBozza()) || {};
    punti = Object.fromEntries(CAMPI.map((k) => {
      const lista = b.punti && Array.isArray(b.punti[k]) ? b.punti[k] : [];
      return [k, lista.map(pulisci).filter(Boolean)];
    }));
    for (const k of CAMPI) {
      nuovo(k).value = (b.nuovo && b.nuovo[k]) || '';
      disegnaPunti(k);
      adatta(nuovo(k));
    }
    $('#e-scrivi').textContent = '';
  }

  function tasto(testo, etichetta, azione) {
    const b = d.createElement('button');
    b.type = 'button';
    b.className = 'cr-mini';
    b.textContent = testo;
    b.setAttribute('aria-label', etichetta);
    b.addEventListener('click', azione);
    return b;
  }

  // Le domande sono tendine: una aperta alla volta (name="domande", e qui per i browser che non lo sanno fare).
  const domande = [...d.querySelectorAll('.cr-domanda')];
  const domandaDi = (k) => domande.find((x) => x.dataset.campi.split(' ').includes(k));
  function apri(k) {
    const x = domandaDi(k);
    if (x) x.open = true;
  }
  for (const x of domande) {
    x.addEventListener('toggle', () => {
      if (!x.open) return;
      for (const y of domande) if (y !== x) y.open = false;
      requestAnimationFrame(() => {
        if (x.getBoundingClientRect().top < 0) x.scrollIntoView({ block: 'start' });
      });
    });
  }
  // Quanti punti ci sono in ogni domanda: si vede anche a tendina chiusa.
  function contaPunti() {
    for (const x of domande) {
      const n = x.dataset.campi.split(' ').reduce((s, k) => s + (punti[k] || []).length, 0);
      x.querySelector('[data-conta]').textContent = n ? `${n} ${n === 1 ? 'punto' : 'punti'}` : '';
    }
  }

  function disegnaPunti(k) {
    $(`#p-${k}`).replaceChildren(...punti[k].map((t, i) => {
      const li = d.createElement('li');
      const span = d.createElement('span');
      span.textContent = t;
      li.append(
        span,
        tasto('Modifica', `Modifica il punto ${i + 1}`, () => modifica(k, i, li)),
        tasto('Togli', `Togli il punto ${i + 1}`, () => {
          punti[k].splice(i, 1);
          disegnaPunti(k);
          salvaBozza();
          nuovo(k).focus();
        })
      );
      return li;
    }));
    contaPunti();
  }

  // Dopo una modifica il fuoco torna sul «Modifica» del punto, o sul campo per aggiungere se il punto non c'è più.
  function rimettiFuoco(k, i) {
    const li = i >= 0 ? $(`#p-${k}`).children[i] : null;
    (li ? li.querySelector('.cr-mini') : nuovo(k)).focus();
  }

  // Modifica sul posto: il punto diventa un campo con «Salva»; vuoto lo toglie, Esc annulla.
  function modifica(k, i, li) {
    const t = d.createElement('textarea');
    t.rows = 1;
    t.maxLength = 500;
    t.value = punti[k][i];
    t.setAttribute('aria-label', `Punto ${i + 1}`);
    const salva = () => {
      const v = pulisci(t.value);
      if (v) punti[k][i] = v;
      else punti[k].splice(i, 1);
      disegnaPunti(k);
      salvaBozza();
      rimettiFuoco(k, v ? i : -1);
    };
    t.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); salva(); }
      else if (e.key === 'Escape') { e.preventDefault(); disegnaPunti(k); rimettiFuoco(k, i); }
    });
    t.addEventListener('input', () => adatta(t));
    const b = d.createElement('button');
    b.type = 'button';
    b.className = 'cr-piu';
    b.textContent = 'Salva';
    b.addEventListener('click', salva);
    li.className = 'cr-modifica';
    li.replaceChildren(t, b);
    adatta(t);
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
  }

  function aggiungi(k) {
    const v = pulisci(nuovo(k).value);
    if (!v) return false;
    punti[k].push(v);
    nuovo(k).value = '';
    adatta(nuovo(k));
    disegnaPunti(k);
    salvaBozza();
    return true;
  }

  for (const k of CAMPI) {
    nuovo(k).addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        aggiungi(k);
      }
    });
  }
  ui.scrivi.addEventListener('click', (e) => {
    const b = e.target.closest('[data-aggiungi]');
    if (!b) return;
    const k = b.dataset.aggiungi;
    aggiungi(k);
    nuovo(k).focus();
  });
  ui.scrivi.addEventListener('input', (e) => {
    if (e.target.id && e.target.id.startsWith('f-')) adatta(e.target);
    salvaBozza();
  });

  const ERR = {
    chiusa: 'Ora si vota.',
    sessione: 'È partita una sessione nuova: invia di nuovo.',
    vuota: 'Aggiungi almeno un punto.',
    troppo_lungo: 'Troppi punti, o un punto troppo lungo.',
    too_many: 'Troppi invii da questa rete: riprova tra poco.'
  };

  ui.scrivi.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#e-scrivi');
    for (const k of CAMPI) aggiungi(k); // una frase scritta e non ancora aggiunta vale come punto
    if (!CAMPI.some((k) => punti[k].length)) {
      err.textContent = ERR.vuota;
      apri('funziona');
      nuovo('funziona').focus();
      return;
    }
    const r = Object.fromEntries(CAMPI.map((k) => [k, punti[k].map((p) => `- ${p}`).join('\n')]));
    const btn = $('#b-invia');
    btn.disabled = true;
    btn.textContent = 'Invio…';
    err.textContent = '';
    try {
      const res = await fetch(`${API}/crm/risposta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessione: stato.sessione, dispositivo: dispositivo(), chiave: chiave(), ...r })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        store.set(kInviate(), '1');
        ancora = false;
        mostra('inviato');
        $('#b-ancora').focus();
      } else {
        err.textContent = ERR[data.error] || 'Non riesco a inviare: riprova tra poco.';
        if (data.error === 'troppo_lungo' && CAMPI.includes(data.campo)) apri(data.campo);
        if (data.error === 'chiusa' || data.error === 'sessione') leggi();
      }
    } catch {
      err.textContent = 'Connessione assente: le risposte restano qui, riprova tra poco.';
    }
    btn.disabled = false;
    btn.textContent = 'Fatto';
  });

  $('#b-ancora').addEventListener('click', () => {
    ancora = true;
    riempiBozza();
    mostra('scrivi');
    apri('funziona');
    nuovo('funziona').focus();
  });

  /* ─── Il voto ─── */

  const scelte = () => [...ui.vota.querySelectorAll('input[name="scelta"]:checked')].map((i) => Number(i.value));

  function preparaVoto() {
    const f = JSON.stringify(stato.proposte);
    if (f === proposteFirma) return contaScelte();
    proposteFirma = f;
    const gia = json(kVoto()) || [];
    const lista = $('#vota-lista');
    lista.replaceChildren(...stato.proposte.map((p) => {
      const l = d.createElement('label');
      l.className = 'cr-scelta';
      const i = d.createElement('input');
      i.type = 'checkbox';
      i.name = 'scelta';
      i.value = String(p.n);
      i.checked = gia.includes(p.n);
      const t = d.createElement('span');
      const s = d.createElement('strong');
      s.textContent = `${p.n}. ${p.titolo}`;
      t.append(s);
      l.append(i, t);
      return l;
    }));
    contaScelte();
  }

  function contaScelte() {
    const n = scelte().length;
    $('#vota-conto').textContent = `${n} di ${MAX_SCELTE}`;
    for (const i of ui.vota.querySelectorAll('input[name="scelta"]')) i.disabled = !i.checked && n >= MAX_SCELTE;
    $('#b-vota').disabled = n === 0;
  }
  ui.vota.addEventListener('change', contaScelte);

  ui.vota.addEventListener('submit', async (e) => {
    e.preventDefault();
    const s = scelte();
    const err = $('#e-vota');
    if (!s.length) return;
    const btn = $('#b-vota');
    btn.disabled = true;
    err.textContent = '';
    try {
      const res = await fetch(`${API}/crm/voto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessione: stato.sessione, dispositivo: dispositivo(), scelte: s })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        store.set(kVoto(), JSON.stringify(s));
        cambia = false;
        mostra('votato');
        $('#b-cambia').focus();
      } else {
        err.textContent = data.error === 'chiusa' ? 'Il voto è chiuso.' : (ERR[data.error] || 'Non riesco a inviare il voto: riprova.');
        if (data.error === 'chiusa' || data.error === 'sessione') leggi();
      }
    } catch {
      err.textContent = 'Connessione assente: riprova tra poco.';
    }
    btn.disabled = false;
    if (!ui.votato.hidden) leggi();
  });

  $('#b-cambia').addEventListener('click', () => {
    cambia = true;
    proposteFirma = '';
    preparaVoto();
    mostra('vota');
  });

  /* ─── Recap ─── */

  function el(tag, testo, cls) {
    const e = d.createElement(tag);
    if (testo !== undefined) e.textContent = testo;
    if (cls) e.className = cls;
    return e;
  }

  // La nuvola di parole: le più nominate al centro, la grandezza dice in quante risposte compaiono.
  function nuvola(parole, cls) {
    const ul = el('ul', undefined, cls);
    ul.setAttribute('aria-label', 'Nuvola di parole: la grandezza dice in quante risposte compaiono');
    const ord = [...(parole || [])].filter((p) => p && p.parola).sort((a, b) => b.quanti - a.quanti || a.parola.localeCompare(b.parola)).slice(0, 30);
    if (!ord.length) return null;
    const max = ord[0].quanti || 1;
    const centro = [];
    ord.forEach((p, i) => (i % 2 ? centro.push(p) : centro.unshift(p)));
    for (const p of centro) {
      const r = p.quanti / max;
      const li = el('li', p.parola, r >= 0.6 ? 'forte' : (r <= 0.25 ? 'lieve' : ''));
      li.style.fontSize = `${(0.95 + Math.sqrt(r) * 0.95).toFixed(2)}em`;
      li.append(el('span', `, ${p.quanti}`, 'cr-nascosto'));
      ul.append(li);
    }
    return ul;
  }

  const COLONNE = [
    ['lavoro', 'Funziona e non funziona', [['funziona', 'Funziona'], ['non_funziona', 'Non funziona']]],
    ['cambiare', 'Aggiungere e togliere', [['aggiungere', 'Da aggiungere'], ['togliere', 'Da togliere']]],
    ['programmi', 'Programmi', [['come', 'Come li fate oggi'], ['serve', 'Per lasciare Numbers']]],
    ['studio', 'Commenti liberi', [['temi', '']]]
  ];

  function recap() {
    const r = stato.recap;
    const conta = (stato.voti && stato.voti.conta) || {};
    const out = [el('h2', 'Riepilogo'), el('p', r.sintesi, 'cr-sintesi')];
    const n = nuvola(r.parole, 'cr-nuvola');
    if (n) out.push(n);

    const prop = [...(stato.proposte || [])].sort((a, b) => (conta[b.n] || 0) - (conta[a.n] || 0) || a.n - b.n);
    if (prop.length) {
      out.push(el('h2', 'Le cose da fare'));
      const ol = el('ol');
      for (const p of prop) {
        const li = el('li');
        const v = conta[p.n] || 0;
        li.append(el('b', String(v)), el('span', p.titolo));
        ol.append(li);
      }
      out.push(ol);
    }

    COLONNE.forEach(([k, titolo, parti], i) => {
      const c = r[k];
      if (!c) return;
      const temi = parti.flatMap(([pk]) => c[pk] || []);
      if (!temi.length) return;
      out.push(el('h2', `${i + 1}. ${titolo}`));
      for (const [pk, sotto] of parti) {
        const lista = c[pk] || [];
        if (!lista.length) continue;
        if (sotto) out.push(el('h3', sotto));
        const ul = el('ul');
        for (const t of lista) {
          const li = el('li');
          li.append(el('b', String(t.quanti)), el('span', t.tema));
          ul.append(li);
        }
        out.push(ul);
      }
    });
    ui.recap.replaceChildren(...out);
  }

  /* ─── Giro ─── */

  leggi();
  setInterval(() => { if (!d.hidden) leggi(); }, OGNI);
  d.addEventListener('visibilitychange', () => { if (!d.hidden) leggi(); });
})();
