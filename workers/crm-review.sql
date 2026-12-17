-- CRM review di Noura (bebroggi.it/crm/): schema del database D1 «bebroggi-crm-review».
-- Si applica con: npx wrangler@4 d1 execute bebroggi-crm-review --remote --file workers/crm-review.sql --config wrangler.preventivi.jsonc
-- Le risposte sono anonime: niente nomi, niente IP, niente orari.
CREATE TABLE IF NOT EXISTS stato (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  fase TEXT NOT NULL,            -- attesa · scrivere · schermo · votare · recap
  sessione INTEGER NOT NULL
);
INSERT OR IGNORE INTO stato (id, fase, sessione) VALUES (1, 'attesa', 1);
CREATE TABLE IF NOT EXISTS risposte (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sessione INTEGER NOT NULL,
  funziona TEXT NOT NULL DEFAULT '',
  migliorare TEXT NOT NULL DEFAULT '',
  serve TEXT NOT NULL DEFAULT '',
  commento TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS risposte_sessione ON risposte (sessione);
CREATE TABLE IF NOT EXISTS analisi (
  sessione INTEGER PRIMARY KEY,
  json TEXT NOT NULL,
  modello TEXT NOT NULL,
  risposte INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS voti (
  sessione INTEGER NOT NULL,
  dispositivo TEXT NOT NULL,     -- numero a caso del telefono, solo per non votare due volte
  scelte TEXT NOT NULL,          -- JSON, i numeri delle proposte
  PRIMARY KEY (sessione, dispositivo)
);
