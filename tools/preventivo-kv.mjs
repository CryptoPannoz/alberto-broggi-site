// Prepara il JSON di un preventivo per il KV del Worker bebroggi-preventivi.
// Uso: node tools/preventivo-kv.mjs _privato/preventivi/<slug>
//   legge <slug>.json (dati: codice, rev, titolo, valido_fino, firma_per, firmatari, email)
//   e <slug>.html (il testo), scrive <slug>.kv.json e stampa il comando per caricarlo.
// I file stanno in _privato/ (fuori da git): contengono gli indirizzi del cliente.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { createHash } from 'node:crypto';

const base = process.argv[2];
if (!base) { console.error('Uso: node tools/preventivo-kv.mjs _privato/preventivi/<slug>'); process.exit(1); }
const slug = basename(base);
if (!/^[a-z0-9-]{3,40}$/.test(slug)) { console.error(`Nome non valido: ${slug}`); process.exit(1); }
const meta = JSON.parse(readFileSync(`${base}.json`, 'utf8'));
const html = readFileSync(`${base}.html`, 'utf8').trim();
for (const k of ['codice', 'rev', 'titolo']) if (!meta[k]) { console.error(`Manca «${k}» in ${base}.json`); process.exit(1); }
if (meta.valido_fino && !/^\d{4}-\d{2}-\d{2}$/.test(meta.valido_fino)) { console.error('valido_fino: AAAA-MM-GG'); process.exit(1); }
writeFileSync(`${base}.kv.json`, JSON.stringify({ ...meta, html }));
console.log(`${slug}: ${html.length} caratteri, impronta ${createHash('sha256').update(html).digest('hex').slice(0, 16)}…`);
console.log(`npx wrangler@4 kv key put doc:${slug} --path ${base}.kv.json --binding P --remote --config wrangler.preventivi.jsonc`);
