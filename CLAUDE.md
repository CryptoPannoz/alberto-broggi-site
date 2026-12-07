# Alberto Broggi — Personal Site

Sito personale (Database Enrichment & Data Engineering).
- **Repo:** github.com/CryptoPannoz/alberto-broggi-site
- **Dominio:** bebroggi.it
- **Deploy:** push su `origin/main` (GitHub Pages, nessun redirect server-side).
- **Lingue:** italiano alla root (`/`, `/hobbies/links.html`), inglese in `/en/`. `/it/` contiene solo stub di redirect (meta refresh + JS) verso la root.
---
*Workspace multi-progetto — vedi `PROJECTS.md` nella radice. GitHub: gh=CryptoPannoz. 🔒 Niente credenziali nei file.*

## Preventivi privati (dal 7/12/2026) — bebroggi.it/<codice>/
Da oggi i preventivi stanno qui, non più in PDF: si leggono con una password e si firmano sulla pagina (mouse, dito o nome scritto).
- **Pagina** `<codice>/index.html` (copia di `nou002/index.html`, cambia solo `data-doc`), stile e logica in `assets/preventivo.{css,js}`. Pagina di prova: `/prova-firma/` (le email vanno solo ad Alberto).
- **Testo e dati** in `_privato/preventivi/<slug>.html` + `<slug>.json` (gitignored: dentro ci sono gli indirizzi del cliente). `node tools/preventivo-kv.mjs _privato/preventivi/<slug>` prepara il file e stampa il comando per caricarlo nel KV.
- **Worker** `bebroggi-preventivi` (`workers/preventivi.js`, `wrangler.preventivi.jsonc`): password (`PASS_<SLUG>`, senza spazi né maiuscole), firma con impronta SHA-256 del testo, IP e ora; una sola firma per preventivo; dopo `valido_fino` non si firma più.
- **Email** dopo la firma: relè Apps Script `workers/preventivi-mail/` (account Google personale, clasp *default*), spedisce dal Gmail di Alberto una copia a lui e una al cliente (`email.cliente` nel JSON). Se il relè non risponde, ritenta alla visita successiva.
- Un preventivo firmato non si modifica: per cambiarlo si fa una nuova revisione con un nuovo slug.
