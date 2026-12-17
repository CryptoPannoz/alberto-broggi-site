-- CRM review di Noura, terzo passo (17/12/2026): le risposte a punti si possono modificare dal telefono che le ha scritte.
-- chiave = SHA-256 di un numero a caso che il telefono tiene per quella sessione (non il numero del voto, non un nome):
-- un nuovo «Fatto» dallo stesso telefono sostituisce la sua risposta invece di aggiungerne un'altra.
-- Si applica una volta: npx wrangler@4 d1 execute bebroggi-crm-review --remote --config wrangler.preventivi.jsonc --file workers/crm-review-3.sql
ALTER TABLE risposte ADD COLUMN chiave TEXT;
CREATE INDEX IF NOT EXISTS risposte_chiave ON risposte (sessione, chiave);
