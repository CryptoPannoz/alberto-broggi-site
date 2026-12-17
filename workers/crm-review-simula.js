// CRM review di Noura: cinque trainer finti per provare l'incontro da soli, SOLO nelle sessioni di prova.
// Lo schermo li fa scrivere e votare con «Simula» (POST /api/crm/sala/simula): nelle sessioni vere il pulsante non c'è
// e il Worker rifiuta. Testi inventati, senza nomi di persone. I «dispositivi» finti passano DISPOSITIVO_RE e contano
// come partecipanti, così il voto si chiude da solo quando vota anche chi prova dal telefono.
export const SIMULATI = [
  {
    dispositivo: 'simulatoreuno0001',
    funziona: 'La scheda del cliente si trova subito, e la sintesi IA prima della seduta mi fa risparmiare tempo: in un minuto so cosa è successo l’ultima volta.',
    non_funziona: 'A volte la pagina resta vecchia dopo un aggiornamento e devo ricaricare. Le notifiche nel Per te sono troppe, alcune doppie.',
    aggiungere: 'Il grafico dei carichi nel tempo per ogni esercizio, da mostrare al cliente.',
    togliere: 'Le card che si ripetono uguali tutti i giorni.',
    programmi: 'Uso Numbers sull’iPad: copio il foglio del mese prima e cambio carichi e serie.',
    serve: 'Duplicare un programma in un tocco e vedere i carichi della volta prima accanto.',
    commento: 'Negli spogliatoi maschili il phon è rotto da settimane. La musica in sala la sera è troppo alta.'
  },
  {
    dispositivo: 'simulatoredue0002',
    funziona: 'Le presenze che vanno su ShowCloud da sole. Il calendario sul telefono è comodo.',
    non_funziona: 'In sala la rete va e viene, e lì il programma diventa lento.',
    aggiungere: 'Una vista settimana per vedere i miei clienti e chi non viene da tanto.',
    togliere: '',
    programmi: 'Su carta per i nuovi, poi Numbers. Con alcuni clienti storici vado a memoria.',
    serve: 'Che funzioni anche senza rete e che sia veloce come Numbers a scrivere le serie.',
    commento: 'Gli orari della sera sono pieni, la mattina presto quasi vuota: forse si possono spostare dei turni.'
  },
  {
    dispositivo: 'simulatoretre0003',
    funziona: 'Le note dopo la seduta: le scrivo in un attimo e le leggono anche i colleghi.',
    non_funziona: 'Troppi passaggi per segnare una seduta fatta. La tastiera copre i campi sull’iPad.',
    aggiungere: 'Un modello di programma per i principianti da cui partire.',
    togliere: 'Alcuni campi dell’anamnesi che nessuno compila.',
    programmi: 'Numbers, un file per cliente. Ci metto anche le foto degli esercizi.',
    serve: 'Importare i miei file Numbers senza riscrivere tutto, e poter stampare il programma per il cliente.',
    commento: 'Servirebbe un armadietto in più per le attrezzature piccole.'
  },
  {
    dispositivo: 'simulatorequattro4',
    funziona: 'La ricerca dei clienti, e i certificati letti in automatico.',
    non_funziona: '',
    aggiungere: 'I progressi del cliente in una pagina da fargli vedere: carichi, presenze, test.',
    togliere: 'Le email automatiche ripetute.',
    programmi: 'Numbers sull’iPad, ma ormai il CRM lo apro comunque per le note.',
    serve: 'Una settimana di prova con un collega che mi faccia vedere come lo usa lui.',
    commento: 'Il riscaldamento dell’area pesi la mattina tarda ad accendersi.'
  },
  {
    dispositivo: 'simulatorecinque5',
    funziona: 'Tutto sommato veloce. Mi piace vedere lo storico delle sedute.',
    non_funziona: 'Le notifiche: troppe e non capisco quali sono importanti.',
    aggiungere: 'Un promemoria quando un cliente non viene da due settimane.',
    togliere: 'Le notifiche doppie.',
    programmi: 'Carta e Numbers, dipende dal cliente.',
    serve: 'Scrivere le serie con meno tocchi e vedere il programma intero in una schermata.',
    commento: 'Più riunioni brevi come questa, magari una al mese. Gli spogliatoi la sera vanno puliti più spesso.'
  }
];
