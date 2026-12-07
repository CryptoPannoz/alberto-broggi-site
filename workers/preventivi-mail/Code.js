// Relè email dei preventivi di bebroggi.it.
// Riceve dal Worker (workers/preventivi.js) un messaggio già pronto e lo spedisce dal Gmail
// del proprietario di questo script. Accetta solo richieste con la chiave giusta: qui c'è solo
// la sua impronta SHA-256 (la chiave sta nei segreti del Worker, MAIL_KEY).
// Il messaggio «perMe» va al proprietario dello script: il suo indirizzo non sta scritto da nessuna parte.
//
// Deploy: clasp push && clasp update-deployment <id>  (vedi README.md)
// Prima volta: dall'editor, lanciare autorizza() e accettare i permessi.

const KEY_SHA256 = 'ef0dce6c0169da95951b2a715fe55dc96efb62535ee834add19568c68791e1e4';
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return out({ ok: false, error: 'bad_json' });
  }
  if (!body || sha256(String(body.key || '')) !== KEY_SHA256) return out({ ok: false, error: 'unauthorized' });

  const m = body.message || {};
  const to = m.perMe ? [Session.getEffectiveUser().getEmail()] : (m.to || []);
  const cc = m.perMe ? [] : (m.cc || []);
  if (!to.length || to.concat(cc).some((a) => !EMAIL_RE.test(String(a)))) return out({ ok: false, error: 'bad_to' });
  if (!m.subject || !m.html) return out({ ok: false, error: 'bad_message' });

  const opts = { htmlBody: m.html, name: 'Alberto Broggi', inlineImages: {}, attachments: [] };
  if (cc.length) opts.cc = cc.join(',');
  Object.keys(m.inline || {}).forEach((cid) => {
    opts.inlineImages[cid] = Utilities.newBlob(Utilities.base64Decode(m.inline[cid]), 'image/png', cid + '.png');
  });
  (m.attachments || []).forEach((a) => {
    opts.attachments.push(Utilities.newBlob(Utilities.base64Decode(a.b64), a.type || 'application/octet-stream', a.name || 'allegato'));
  });

  try {
    MailApp.sendEmail(to.join(','), String(m.subject).slice(0, 250), String(m.text || 'Messaggio in HTML.'), opts);
  } catch (err) {
    return out({ ok: false, error: 'send_failed', detail: String(err).slice(0, 200) });
  }
  return out({ ok: true, quota: MailApp.getRemainingDailyQuota() });
}

function doGet() {
  return out({ ok: true, service: 'preventivi-mail' });
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function sha256(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map((b) => ('0' + (b & 255).toString(16)).slice(-2))
    .join('');
}

// Da lanciare una volta dall'editor: chiede i permessi (inviare email, leggere il proprio indirizzo).
function autorizza() {
  Logger.log('Relè pronto per ' + Session.getEffectiveUser().getEmail() + ': ' + MailApp.getRemainingDailyQuota() + ' email disponibili oggi.');
}
