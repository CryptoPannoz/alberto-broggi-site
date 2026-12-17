/* CRM review di Noura, la pagina dei trainer (bebroggi.it/crm/).
   La pagina chiede al Worker la fase ogni pochi secondi e mostra le quattro domande (le prime tre in due parti, aperte
   da subito). Dal 17/12 niente voto né recap sul telefono. Le risposte sono anonime: niente nomi, niente account.
   Le risposte sono elenchi di punti, restano sul telefono e si modificano finché la sessione è aperta («Modifica le
   risposte»). Il numero a caso del telefono non è legato alle risposte. */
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
  const OGNI = 4000;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* memoria non disponibile */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* idem */ } }
  };
  const json = (k) => { try { return JSON.parse(store.get(k) || 'null'); } catch { return null; } };

  const viste = ['carica', 'attesa', 'scrivi', 'inviato', 'schermo'];
  const ui = Object.fromEntries(viste.map((v) => [v, $(`#v-${v}`)]));
  const rete = $('#cr-rete');
  const prova = $('#cr-prova');

  let stato = null;       // { fase, sessione, prova }
  let firma = '';         // per non ridisegnare se non cambia niente
  let ancora = false;     // «Modifica le risposte»

  const kBozza = () => `crm:bozza:${stato.sessione}`;
  const kInviate = () => `crm:inviate:${stato.sessione}`;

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
    if (!prima || prima.sessione !== s.sessione) ancora = false;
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
    if (fase === 'schermo' || fase === 'votare' || fase === 'recap') { // dal 17/12 niente voto: resta per le sessioni di prima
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
    chiusa: 'La sessione è chiusa.',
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

  /* ─── Giro ─── */

  leggi();
  setInterval(() => { if (!d.hidden) leggi(); }, OGNI);
  d.addEventListener('visibilitychange', () => { if (!d.hidden) leggi(); });
})();
