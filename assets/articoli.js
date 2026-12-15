/* Articoli del blog per la bacheca (assets/bacheca.js), usata in home IT ed EN e in blog/index.html.
   Nuovo articolo: aggiungi una voce in cima, con almeno un'immagine. Le miniature (600 px di larghezza)
   stanno in assets/img/bacheca/ con lo stesso nome del file grande:
     sips -s format jpeg -s formatOptions 72 --resampleWidth 600 <immagine> --out assets/img/bacheca/<nome>.jpg
   Percorsi relativi alla radice del sito. cat: casi | app | fatti. Ricordati anche sitemap.xml e il JSON-LD del blog. */
window.ARTICOLI = [
  {
    id: "noura-crm", date: "2026-12-15", cat: "casi",
    href: "blog/noura-crm.html",
    it: { title: "Il CRM di Noura: dalla consulenza a uno studio che cambia da solo i suoi strumenti",
          sum: "Quattro sessioni ad agosto, un CRM in produzione a ottobre, l’AI accesa un passo alla volta, e oggi la direzione e lo staff che lo modificano con Claude Code. Senza mostrare un solo dato dei clienti." },
    en: { title: "Noura’s CRM: from a consulting pilot to a studio that changes its own tools",
          sum: "Four sessions in August, a CRM in production in October, AI switched on one step at a time, and today management and staff who change it themselves with Claude Code. Without showing a single client record." },
    imgs: [
      { src: "assets/img/noura-crm-scheda.jpg", w: 1800, h: 1125, it: "Il CRM di Noura, con dati inventati", en: "Noura’s CRM, with made-up data" },
      { src: "assets/img/noura-crm-clienti.jpg", w: 1800, h: 1125, it: "L’elenco dei clienti, tutti inventati", en: "The client list, all made up" },
      { src: "assets/img/noura-crm-dashboard.jpg", w: 1800, h: 1125, it: "La pagina «Oggi» di un trainer", en: "A trainer’s Today page" }
    ]
  },
  {
    id: "thalassa", date: "2026-12-13", cat: "casi",
    href: "blog/barcolana-ai-hackathon-thalassa.html",
    it: { title: "Barcolana AI Sea Hackathon: THALASSA, il progetto del Team 7",
          sum: "Due giorni a Trieste e un’idea: 25 boe luminose che mostrano dal molo come sta il mare, una web app con i dati veri del golfo e una versione per le scuole." },
    en: { title: "Barcolana AI Sea Hackathon: THALASSA, Team 7’s project",
          sum: "Two days in Trieste and one idea: 25 glowing buoys that show from the pier how the sea is doing, a web app with real data from the Gulf and a version for schools." },
    imgs: [
      { src: "assets/img/blog/thalassa-molo.jpg", w: 1280, h: 720, it: "THALASSA accanto al Molo Audace, in un rendering del progetto", en: "THALASSA next to Molo Audace, a project rendering" },
      { src: "assets/img/blog/thalassa-team-7.jpg", w: 1600, h: 893, it: "Il Team 7 nel disegno fatto con l’AI per il pitch", en: "Team 7 in the AI drawing made for the pitch" }
    ]
  },
  {
    id: "bitcoin", date: "2026-12-07", cat: "fatti",
    href: "blog/bitcoin-quantum-dicembre-2026.html", hrefEn: "en/blog/bitcoin-quantum-december-2026.html",
    it: { title: "Bitcoin è morto? Spiegato a mia nonna",
          sum: "L’IPO di Anthropic, il paper «galattico», l’avviso della NSA e il crollo fino a 41.000 dollari: la cronologia giorno per giorno e perché nessuno ha bucato Bitcoin. Dato per morto 515 volte, e ancora qui." },
    en: { title: "Is Bitcoin dead? Explained to my grandma",
          sum: "Anthropic’s IPO, a “galactic” math paper, an NSA advisory and a crash to nearly $41,000: the day-by-day timeline, and why nobody broke Bitcoin. Declared dead 515 times, and still here." },
    imgs: [
      { src: "assets/img/blog/bitcoin-quantum-copertina-it.jpg", srcEn: "assets/img/blog/bitcoin-quantum-cover-en.jpg", w: 1600, h: 900, it: "Dato per morto 515 volte dal 2010, secondo bitcoindeaths.com", en: "Declared dead 515 times since 2010, according to bitcoindeaths.com" },
      { src: "assets/img/blog/bitcoin-quantum-cronologia-it.jpg", srcEn: "assets/img/blog/bitcoin-quantum-timeline-en.jpg", w: 1600, h: 900, it: "La cronologia in un’immagine", en: "The timeline in one picture" },
      { src: "assets/img/blog/bitcoin-quantum-saylor.jpg", w: 543, h: 720, it: "Michael Saylor", en: "Michael Saylor" },
      { src: "assets/img/blog/bitcoin-quantum-adam-back.jpg", w: 480, h: 720, it: "Adam Back", en: "Adam Back" }
    ]
  },
  {
    id: "triestevillas", date: "2026-10-22", cat: "casi",
    href: "blog/triestevillas-claude.html",
    it: { title: "Due ville, uno chalet e un annuncio come non l’avevamo mai visto",
          sum: "La scheda 0161 di TriesteVillas, fatta con Claude: il mare misurato ogni quattro metri, il borgo in 3D, la pensione del 1913 e cosa manca, scritto chiaro." },
    en: { title: "Two villas, a chalet and a listing like we had never seen",
          sum: "TriesteVillas listing 0161, built with Claude: the sea view measured every four metres, the hillside in 3D, a 1913 guesthouse and what is missing, in plain words." },
    imgs: [
      { src: "assets/img/blog/triestevillas-0161-copertina.jpg", w: 1400, h: 848, it: "La scheda n. 0161 su triestevillas.com", en: "Listing 0161 on triestevillas.com" },
      { src: "assets/img/blog/triestevillas-0161-borgo-3d.jpg", w: 1400, h: 848, it: "Il pendio ricostruito dal rilievo laser della Regione", en: "The hillside rebuilt from the Region’s laser survey" },
      { src: "assets/img/blog/triestevillas-0161-mare-93.jpg", w: 1400, h: 848, it: "La tavola dell’orizzonte dal primo piano", en: "The horizon chart from the first floor" },
      { src: "assets/img/blog/triestevillas-0161-pensione-1913.jpg", w: 1400, h: 848, it: "Allora e oggi, dallo stesso lato del pendio", en: "Then and now, from the same side of the hill" },
      { src: "assets/img/blog/triestevillas-0161-tempi-in-auto.jpg", w: 1400, h: 848, it: "Ogni meta nella sua direzione vera: la distanza è il tempo in auto", en: "Each place in its true direction: the distance is the driving time" }
    ]
  },
  {
    id: "vento-barcolana", date: "2026-10-05", cat: "app",
    href: "blog/vento-barcolana.html",
    it: { title: "Vento Barcolana in tempo reale: il tool costruito con Barcolana",
          sum: "La mappa del percorso della regata più grande del mondo con il vento live da 6 centraline e boe del golfo, andature e vele lato per lato." },
    en: { title: "Vento Barcolana: real-time wind on the race course",
          sum: "The course map of the world’s largest regatta with live wind from 6 stations and buoys across the Gulf, points of sail and sails leg by leg." },
    imgs: [
      { src: "assets/img/proj-vento-barcolana-desktop.webp", thumb: "assets/img/bacheca/proj-vento-barcolana-desktop.jpg", w: 1600, h: 1000, it: "Il percorso con il vento live", en: "The course with live wind" },
      { src: "assets/img/proj-vento-barcolana-phone.webp", thumb: "assets/img/bacheca/proj-vento-barcolana-phone.jpg", w: 540, h: 1169, it: "La versione per il telefono", en: "The phone version" }
    ]
  },
  {
    id: "fiscalninja", date: "2026-08-21", cat: "app",
    href: "blog/fiscalninja.html",
    it: { title: "FiscalNinja: il calcolo delle tasse del forfettario, dagli incassi all’F24",
          sum: "Legge gli incassi da Fatture in Cloud, calcola per cassa imposta sostitutiva, INPS e acconti, e pianifica gli F24. In sviluppo." },
    en: { title: "FiscalNinja: taxes computed at every invoice you cash in",
          sum: "Reads payments from Fatture in Cloud, computes flat tax, INPS and advance payments on a cash basis, and plans the F24 payments. In development." },
    imgs: [
      { src: "assets/img/dev-fiscalninja.svg", thumb: "assets/img/dev-fiscalninja.svg", w: 1280, h: 720, it: "Il cruscotto, con dati di esempio", en: "The dashboard, with sample data" }
    ]
  },
  {
    id: "consumi-casa", date: "2026-08-20", cat: "app",
    href: "blog/consumi-casa.html",
    it: { title: "Quanto costano le bollette all’anno? Lo stimatore dei consumi di casa",
          sum: "Luce, gas, acqua e Wi-Fi stimati dal numero di occupanti, circa 600 € fissi più 450 € a persona, con ogni voce correggibile con le bollette vere." },
    en: { title: "How much do utility bills cost a year? The household cost estimator",
          sum: "Electricity, gas, water and Wi-Fi estimated from the number of occupants, about €600 fixed plus €450 per person, each line adjustable with your real bills." },
    imgs: [
      { src: "assets/img/blog/consumi-casa-strumento.jpg", w: 1000, h: 1250, it: "Occupanti, voci di spesa e totale annuo", en: "Occupants, cost lines and yearly total" }
    ]
  },
  {
    id: "rendita-affitti", date: "2026-08-18", cat: "app",
    href: "blog/rendita-affitti.html",
    it: { title: "Quanto rende un immobile in affitto? Quattro regimi a confronto",
          sum: "Affitto breve, medio termine, 4+4 libero e 3+2 concordato al netto di occupazione, cedolare secca e IMU. Dati OMI e Airbnb." },
    en: { title: "What does a property really yield? Four rental regimes compared",
          sum: "Short stays, mid-term, 4+4 and 3+2 regulated leases, net of occupancy, flat tax and IMU. OMI and Airbnb data." },
    imgs: [
      { src: "assets/img/blog/rendita-affitti-strumento.jpg", w: 1000, h: 1300, it: "L’immobile e i costi comuni ai quattro scenari", en: "The property and the costs shared by the four scenarios" }
    ]
  },
  {
    id: "holiday-radar", date: "2026-08-05", cat: "app",
    href: "blog/holiday-radar.html",
    it: { title: "Holiday Radar: quando sono in vacanza i mercati che raggiungono la tua casa?",
          sum: "1.318 festività europee incrociate con i tempi di guida reali: un punteggio di domanda per ogni settimana, con export CSV e .ics." },
    en: { title: "Holiday Radar: when your reachable markets go on holiday",
          sum: "1,318 European holidays crossed with real driving times: one demand score per week, with CSV and .ics export." },
    imgs: [
      { src: "assets/img/blog/holiday-radar-mappa.jpg", w: 1600, h: 1093, it: "Si parte dalla casa sulla mappa", en: "It starts from the house on the map" },
      { src: "assets/img/blog/holiday-radar-telefono.jpg", w: 800, h: 1376, it: "Sul telefono", en: "On the phone" }
    ]
  },
  {
    id: "affitto-vs-acquisto", date: "2026-07-27", cat: "app",
    href: "blog/affitto-vs-acquisto.html",
    it: { title: "Conviene comprare casa o affittare? Il confronto giusto è sul patrimonio",
          sum: "Non rata contro canone: quanto patrimonio netto resta dopo N anni, se chi affitta investe la differenza in BTP, ETF o Bitcoin." },
    en: { title: "Buy or rent? The right comparison is net worth",
          sum: "Not mortgage against rent: how much net worth is left after N years, if the renter invests the difference in bonds, ETFs or Bitcoin." },
    imgs: [
      { src: "assets/img/og-affitto-vs-acquisto.png", thumb: "assets/img/bacheca/og-affitto-vs-acquisto.jpg", w: 1200, h: 630, it: "Il confronto sul patrimonio", en: "Comparing net worth" },
      { src: "assets/img/blog/affitto-vs-acquisto-telefono.jpg", w: 800, h: 1280, it: "Il primo passo, sul telefono", en: "The first step, on the phone" }
    ]
  },
  {
    id: "101-desideri", date: "2026-07-17", cat: "app",
    href: "blog/101-desideri.html",
    it: { title: "101 Desideri: l’app per il metodo di Igor Sibaldi",
          sum: "Una PWA che guida il metodo: 150 desideri in brutta, la scelta dei 101, le regole verificate mentre scrivi, la lettura quotidiana, offline, in italiano, inglese e tedesco." },
    en: { title: "101 Wishes: the app for Igor Sibaldi’s method",
          sum: "A PWA that guides the method: 150 wishes in draft, picking the 101, rules checked as you write, a daily reading, offline, in Italian, English and German." },
    imgs: [
      { src: "assets/img/dev-101-desideri.png", thumb: "assets/img/bacheca/dev-101-desideri.jpg", w: 1280, h: 720, it: "L’app", en: "The app" }
    ]
  },
  {
    id: "ventotrieste", date: "2025-07-25", cat: "app",
    href: "blog/ventotrieste.html",
    it: { title: "Vento a Trieste in tempo reale: perché ho costruito VentoTrieste.info",
          sum: "Stazioni live, raffiche, previsioni, stato del mare e webcam del golfo in una pagina. Nata per il wingfoil a Barcola e Duino." },
    en: { title: "Real-time wind in Trieste: why I built VentoTrieste.info",
          sum: "Live stations, gusts, forecasts, sea state and webcams of the Gulf on one page. Born for wingfoiling at Barcola and Duino." },
    imgs: [
      { src: "assets/img/dev-vento-trieste.png", thumb: "assets/img/bacheca/dev-vento-trieste.jpg", w: 1280, h: 720, it: "Le stazioni del golfo in una pagina", en: "The Gulf’s stations on one page" },
      { src: "assets/img/foil-barcola.jpg", w: 1080, h: 719, it: "Wingfoil a Barcola", en: "Wingfoiling at Barcola" }
    ]
  }
];
