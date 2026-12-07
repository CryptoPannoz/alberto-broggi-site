# Relè email di bebroggi.it (preventivi e questionari)

Apps Script (account Google personale di Alberto, utente clasp *default*) pubblicato come web app.
Il Worker `bebroggi-preventivi` (`workers/preventivi.js`) lo chiama dopo ogni firma: una email al
proprietario dello script e una al cliente, spedite dal suo Gmail. Il Worker `bebroggi-questionari`
(`workers/questionari.js`) lo usa solo per gli avvisi ad Alberto quando un cliente compila (`perMe`).

- Ogni Worker ha la sua chiave nei propri segreti (`MAIL_KEY`); qui solo le impronte SHA-256 (`KEYS_SHA256` in `Code.js`).
  La chiave dei questionari è anche nel Portachiavi del Mac («bebroggi-questionari MAIL_KEY»), per le prove in locale.
- L'URL della web app sta nei segreti dei Worker (`MAIL_URL`).
- Prima volta: aprire lo script (`clasp open-script`), lanciare `autorizza()` e accettare i permessi.
- Aggiornare: `clasp push`, poi `clasp update-deployment <deploymentId>` (l'id: `clasp list-deployments`).
- `.clasp.json` non va su GitHub (gitignore della cartella).
