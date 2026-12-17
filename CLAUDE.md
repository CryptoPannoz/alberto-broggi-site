# Alberto Broggi — Personal Site

Sito personale (Database Enrichment & Data Engineering).
- **Repo:** github.com/CryptoPannoz/alberto-broggi-site
- **Dominio:** bebroggi.it
- **Deploy:** push su `origin/main` (GitHub Pages, nessun redirect server-side).
- **Lingue:** italiano alla root (`/`, `/hobbies/links.html`), inglese in `/en/`. `/it/` contiene solo stub di redirect (meta refresh + JS) verso la root.
---
*Workspace multi-progetto — vedi `PROJECTS.md` nella radice. GitHub: gh=CryptoPannoz. 🔒 Niente credenziali nei file.*

## Blog: la bacheca degli articoli (dal 15/12/2026)
Gli articoli non sono più elenchi: home IT, home EN e `blog/index.html` mostrano una bacheca di immagini a muro; ogni immagine si apre in una «bolla» sopra la pagina (filtri, frecce, Esc, link diretto `#articolo-<id>`).
- **Dati** in `assets/articoli.js` (una voce per articolo, titoli e sommari IT ed EN, immagini con didascalia); codice e stile in `assets/bacheca.{js,css}`.
- **Articolo nuovo**: voce in cima a `assets/articoli.js`, miniatura da 600 px in `assets/img/bacheca/` (comando nel commento del file), poi `sitemap.xml`, il JSON-LD e il `<noscript>` di `blog/index.html`. Se lo strumento non ha immagini, uno screenshot vero (Chrome headless), mai immagini decorative.

## Preventivi privati (dal 7/12/2026) — bebroggi.it/<codice>/
Da oggi i preventivi stanno qui, non più in PDF: si leggono con una password e si firmano sulla pagina (mouse, dito o nome scritto).
- **Pagina** `<codice>/index.html` (copia di `nou002/index.html`, cambia solo `data-doc`), stile e logica in `assets/preventivo.{css,js}`. Pagina di prova: `/prova-firma/` (le email vanno solo ad Alberto).
- **Testo e dati** in `_privato/preventivi/<slug>.html` + `<slug>.json` (gitignored: dentro ci sono gli indirizzi del cliente). `node tools/preventivo-kv.mjs _privato/preventivi/<slug>` prepara il file e stampa il comando per caricarlo nel KV.
- **Worker** `bebroggi-preventivi` (`workers/preventivi.js`, `wrangler.preventivi.jsonc`): password (`PASS_<SLUG>`, senza spazi né maiuscole), firma con impronta SHA-256 del testo, IP e ora; una sola firma per preventivo; dopo `valido_fino` non si firma più. Con `firmatari` nel JSON si firma solo come una di quelle persone, per conto di `firma_per` (Noura: sempre per BAF, firma Alex o Federico).
- **Email** dopo la firma: relè Apps Script `workers/preventivi-mail/` (account Google personale, clasp *default*), spedisce dal Gmail di Alberto una copia a lui e una al cliente (`email.cliente` nel JSON). Se il relè non risponde, ritenta alla visita successiva. La copia allegata è un **PDF** stampato dal Worker con Browser Run (binding `BROWSER`, `@cloudflare/puppeteer` in `workers/package.json`: prima del deploy `cd workers && npm ci`); se il PDF non riesce, allega l'HTML. `firma.mail.allegato` dice quale è partito.
- Un preventivo firmato non si modifica: per cambiarlo si fa una nuova revisione con un nuovo slug.
- **Stile (deciso da Alberto il 7/12/2026)**: documento professionale, semplice, pulito. Niente bandiere né titoli ad effetto; il giallo del sito solo come accento (riquadro scuro del prezzo con la cifra in giallo, tasto per firmare, segni degli obiettivi), chiesto da Alberto la sera stessa. Il prezzo deve essere chiarissimo; niente tariffe orarie per attività extra. Il contenuto si organizza **per obiettivi** (pacchetti di risultati, ognuno con il suo criterio di accettazione), non per mesi o settimane: il prezzo vale per l'insieme dei risultati, non per il tempo. Struttura modello: intestazione da lettera · riquadro «La proposta in sintesi» (`.pv-key`: corrispettivo, sedute, pagamento; la pagina ci aggiunge il tasto per firmare) · 1 Oggetto · 2 Obiettivi aperti · 3 Ruoli, 4 Corrispettivo e pagamento, 5 Condizioni a tendina (`<details class="pv-sec pv-fold">`, aperte in stampa e nella copia firmata) · 6 Per accettazione, con la barra «Firma per accettazione» in basso mentre si legge (vedi `_privato/preventivi/nou002.html`).

## Presentazioni private (dal 16/12/2026) — bebroggi.it/<slug>/
Slide da mostrare a un cliente, con password (es. `/noura/`, incontro con i trainer di Noura del 17/12/2026).
- **Pagina** `<slug>/index.html` (copia di `noura/index.html`, cambia `data-doc` e il testo dell'accesso), stile e logica in `assets/presentazione.{css,js}`: una slide alla volta scalata sullo schermo (1920×1080), frecce, tocco, dito di lato, N per le note di chi parla, F per lo schermo intero, `#3` per aprire alla terza slide.
- **Slide** in `_privato/presentazioni/<slug>.html` (gitignored): ogni `<section>` è una slide, il suo `<aside>` sono le note; classi e palette in fondo a `presentazione.css`. Dati in `<slug>.json` con `tipo: "presentazione"` e **`valido_fino` nel passato**, così il Worker non accetta firme.
- **Nessun Worker nuovo**: usa `bebroggi-preventivi` (KV `doc:<slug>`, password `PASS_<SLUG>`). Si carica con `node tools/preventivo-kv.mjs _privato/presentazioni/<slug>` e il comando che stampa; dopo il primo caricamento il Worker può metterci un minuto a vederlo.

## CRM review di Noura (dal 17/12/2026) — bebroggi.it/crm/ e lo schermo in /noura/
Raccolta anonima in sala: i trainer scrivono dal telefono, Alberto guida dallo schermo, Claude rilegge, poi si vota.
- **Telefono** `crm/index.html` (pubblica, `noindex`, logo Noura), logica `assets/crm-review.js`: quattro domande, le prime tre in due campi (1 funziona / non funziona · 2 aggiungerei / toglierei · 3 programmi: come li fai oggi / cosa serve per lasciare Numbers · 4 commenti liberi, anche sullo studio), voto fino a tre proposte, riepilogo con la nuvola. Bozza e numero a caso del telefono in `localStorage`.
- **Schermo della sala** in `/noura/` → menu → «CRM review» (`#sala`), logica `assets/crm-sala.js`, stile `assets/crm-review.css`. Un pulsante porta avanti l'incontro: apri la raccolta → chiudi → analizza con l'IA → apri il voto. Il voto **si chiude da solo** quando ha votato ogni telefono che ha scritto (tabella `partecipanti`, non legata alle risposte), o con «Chiudi il voto». Schede 1-5: entrate (QR), risposte, sintesi con la nuvola di parole, colonne (sintesi e temi per domanda), voto. Niente timer (Alberto, 17/12).
- **Sessioni e archivio**: «Sessioni» apre l'elenco; «Nuova sessione» o «Nuova sessione di prova» (i telefoni lo dicono). Niente si cancella: ogni sessione si riapre in sola lettura e si scarica in Markdown; un'analisi rifatta passa in `analisi_vecchie` (Alberto: «tutte queste cose devono essere salvate»).
- **Worker**: le rotte `/api/crm/*` stanno nel Worker dei preventivi (`workers/crm-review.js`, importato da `preventivi.js`); lo schermo usa il token di `/noura/` (stessa password). Database **D1** `bebroggi-crm-review` (binding `CRM`, schema in `workers/crm-review.sql` + `crm-review-2.sql`, già applicati in produzione il 17/12): niente nomi, IP o orari delle risposte.
- **IA**: `claude-opus-5-5` con output in JSON (sintesi, parole della nuvola, temi per colonna, proposte), segreto `ANTHROPIC_API_KEY` del Worker (`npx wrangler@4 secret put ANTHROPIC_API_KEY --config wrangler.preventivi.jsonc`, lo mette Alberto). Senza chiave lo schermo lo dice e il resto funziona.
- **Prova in locale**: `npx wrangler@4 dev --local --port 8787 --config wrangler.preventivi.jsonc --var SESSION_KEY:… --var PASS_NOURA:…` (prima gli schemi con `d1 execute --local` e `kv key put --local --binding P doc:noura --path _privato/presentazioni/noura.kv.json`) e le pagine con `?api=http://localhost:8787/api`.

## Questionari privati (dal 5/12/2026) — bebroggi.it/<cliente>/
Questionari per i clienti, con password e risposte salvate mentre scrivono (es. `/stellaimmobiliare/`).
- **Pagina** `<cliente>/index.html`, stile e logica in `assets/questionario.{css,js}`. Domande in `_privato/questionari/<slug>.json` (gitignored), da caricare nel KV dopo ogni modifica (comando in `wrangler.questionari.jsonc`).
- **Worker** `bebroggi-questionari` (`workers/questionari.js`): password `PASS_<SLUG>`, risposte e registro nel KV `Q`.
- **Avvisi ad Alberto** (dal 7/12/2026): un cron ogni 10 minuti manda un'email quando un cliente ha compilato, 15 minuti dopo l'ultima modifica (una sola email ogni volta che compila), con le risposte nuove o cambiate; subito se segna il questionario come completo. Passa dal relè `workers/preventivi-mail/` con una chiave sua (`MAIL_KEY` del Worker, copia nel Portachiavi del Mac). Stato dell'ultimo avviso in `notify:<slug>`. Dal 7/12 anche un avviso di **apertura** (password inserita o ritorno su un dispositivo già entrato), con dispositivo e città approssimativa, al massimo uno ogni 3 ore per questionario (`seen:<slug>`); arriva anche quando apre Alberto.
- **Stile (deciso da Alberto il 7/12/2026)**: lo stesso dei preventivi. Niente bandiere né decorazioni, sezioni numerate (1, 2, 3; domande 1.1, 1.2), una colonna, poche sezioni (5 per Stella).
