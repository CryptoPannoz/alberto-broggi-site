-- CRM review di Noura, seconda versione (17/12/2026): domande in due parti, sessioni di prova, archivio, voto che si
-- chiude da solo. Si applica UNA volta, dopo crm-review.sql:
--   npx wrangler@4 d1 execute bebroggi-crm-review --remote --file workers/crm-review-2.sql --config wrangler.preventivi.jsonc
-- Solo aggiunte: niente si cancella.
ALTER TABLE risposte ADD COLUMN non_funziona TEXT NOT NULL DEFAULT '';
ALTER TABLE risposte ADD COLUMN aggiungere TEXT NOT NULL DEFAULT '';
ALTER TABLE risposte ADD COLUMN togliere TEXT NOT NULL DEFAULT '';
ALTER TABLE risposte ADD COLUMN programmi TEXT NOT NULL DEFAULT '';
-- Ogni sessione: prova (1) o vera (0), e quando è stata aperta.
CREATE TABLE IF NOT EXISTS sessioni (
  id INTEGER PRIMARY KEY,
  prova INTEGER NOT NULL DEFAULT 0,
  creata TEXT NOT NULL
);
INSERT OR IGNORE INTO sessioni (id, prova, creata) SELECT sessione, 1, '2026-12-16T00:00:00.000Z' FROM stato WHERE id = 1;
-- I telefoni che hanno scritto (numero a caso, non legato alle risposte): servono a chiudere il voto quando hanno votato tutti.
CREATE TABLE IF NOT EXISTS partecipanti (
  sessione INTEGER NOT NULL,
  dispositivo TEXT NOT NULL,
  PRIMARY KEY (sessione, dispositivo)
);
-- Un'analisi rifatta non si perde: quella di prima finisce qui.
CREATE TABLE IF NOT EXISTS analisi_vecchie (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sessione INTEGER NOT NULL,
  json TEXT NOT NULL,
  modello TEXT NOT NULL,
  risposte INTEGER NOT NULL,
  sostituita TEXT NOT NULL
);
