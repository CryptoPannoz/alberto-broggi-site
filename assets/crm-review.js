/* CRM review di Noura, la pagina dei trainer (bebroggi.it/crm/).
   La pagina chiede al Worker la fase ogni pochi secondi e mostra quello che serve: l'attesa, le quattro domande
   (le prime tre in due parti), lo schermo, il voto, il recap. Le risposte sono anonime: niente nomi, niente account.
   Una bozza resta sul telefono finché non si invia. Il numero a caso del telefono serve solo a non votare due volte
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
  let ancora = false;     // «Scrivi un'altra risposta»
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
      $('#schermo-bozza').hidden = !(prima && prima.fase === 'scrivere' && b && CAMPI.some((k) => (b[k] || '').trim()));
      return mostra('schermo');
    }
    mostra('attesa');
  }

  /* ─── Le quattro domande ─── */

  const campo = (k) => $(`#f-${k}`);

  function riempiBozza() {
    const b = json(kBozza()) || {};
    for (const k of CAMPI) campo(k).value = b[k] || '';
    $('#e-scrivi').textContent = '';
  }

  ui.scrivi.addEventListener('input', () => {
    if (!stato) return;
    store.set(kBozza(), JSON.stringify(Object.fromEntries(CAMPI.map((k) => [k, campo(k).value]))));
  });

  const ERR = {
    chiusa: 'La raccolta è chiusa.',
    sessione: 'La raccolta è ripartita: ricontrolla e invia di nuovo.',
    vuota: 'Scrivi almeno una risposta.',
    troppo_lungo: 'Una risposta è troppo lunga: accorciala un po’.',
    too_many: 'Troppi invii da questa rete: riprova tra poco.'
  };

  ui.scrivi.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = $('#e-scrivi');
    const r = Object.fromEntries(CAMPI.map((k) => [k, campo(k).value.trim()]));
    if (!CAMPI.some((k) => r[k].length >= 2)) {
      err.textContent = ERR.vuota;
      campo('funziona').focus();
      return;
    }
    const btn = $('#b-invia');
    btn.disabled = true;
    btn.textContent = 'Invio…';
    err.textContent = '';
    try {
      const res = await fetch(`${API}/crm/risposta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessione: stato.sessione, dispositivo: dispositivo(), ...r })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        store.del(kBozza());
        store.set(kInviate(), String(Number(store.get(kInviate()) || 0) + 1));
        ancora = false;
        for (const k of CAMPI) campo(k).value = '';
        mostra('inviato');
        $('#b-ancora').focus();
      } else {
        err.textContent = ERR[data.error] || 'Non riesco a inviare: riprova tra poco.';
        if (data.error === 'chiusa' || data.error === 'sessione') leggi();
      }
    } catch {
      err.textContent = 'Connessione assente: la risposta resta qui, riprova tra poco.';
    }
    btn.disabled = false;
    btn.textContent = 'Invia';
  });

  $('#b-ancora').addEventListener('click', () => {
    ancora = true;
    riempiBozza();
    mostra('scrivi');
    campo('funziona').focus();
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
      const sp = d.createElement('span');
      sp.textContent = p.perche;
      t.append(s, sp);
      l.append(i, t);
      return l;
    }));
    contaScelte();
  }

  function contaScelte() {
    const n = scelte().length;
    $('#vota-conto').textContent = `Scelte: ${n} di ${MAX_SCELTE}`;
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
      li.title = `${p.quanti} ${p.quanti === 1 ? 'risposta' : 'risposte'}`;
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
    const out = [el('h2', 'Com’è andata'), el('p', r.sintesi, 'cr-sintesi')];
    const n = nuvola(r.parole, 'cr-nuvola');
    if (n) out.push(n);

    const prop = [...(stato.proposte || [])].sort((a, b) => (conta[b.n] || 0) - (conta[a.n] || 0) || a.n - b.n);
    if (prop.length) {
      out.push(el('h2', 'Le cose da fare'));
      const ol = el('ol');
      for (const p of prop) {
        const li = el('li');
        const v = conta[p.n] || 0;
        const t = el('span', p.titolo);
        t.append(el('small', `${v} ${v === 1 ? 'voto' : 'voti'}`));
        li.append(el('b', String(v)), t);
        ol.append(li);
      }
      out.push(ol);
    }

    COLONNE.forEach(([k, titolo, parti], i) => {
      const c = r[k];
      if (!c) return;
      const temi = parti.flatMap(([pk]) => c[pk] || []);
      if (!temi.length && !c.sintesi) return;
      out.push(el('h2', `${i + 1}. ${titolo}`));
      if (c.sintesi) out.push(el('p', c.sintesi, 'cr-col-sintesi'));
      for (const [pk, sotto] of parti) {
        const lista = c[pk] || [];
        if (!lista.length) continue;
        if (sotto) out.push(el('h3', sotto));
        const ul = el('ul');
        for (const t of lista) {
          const li = el('li');
          const s = el('span', t.tema);
          if (t.citazione) s.append(el('small', `«${t.citazione}»`));
          li.append(el('b', String(t.quanti)), s);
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
