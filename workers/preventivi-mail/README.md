# Relè email dei preventivi

Apps Script (account Google personale di Alberto, utente clasp *default*) pubblicato come web app.
Il Worker `bebroggi-preventivi` (`workers/preventivi.js`) lo chiama dopo ogni firma: una email al
proprietario dello script e una al cliente, spedite dal suo Gmail.

- La chiave sta nei segreti del Worker (`MAIL_KEY`); qui solo la sua impronta SHA-256 (`KEY_SHA256` in `Code.js`).
- L'URL della web app sta nei segreti del Worker (`MAIL_URL`).
- Prima volta: aprire lo script (`clasp open-script`), lanciare `autorizza()` e accettare i permessi.
- Aggiornare: `clasp push`, poi `clasp update-deployment <deploymentId>` (l'id: `clasp list-deployments`).
- `.clasp.json` non va su GitHub (gitignore della cartella).
