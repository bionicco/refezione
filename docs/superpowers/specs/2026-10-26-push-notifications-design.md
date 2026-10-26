# Design: notifiche push per scuola

Data: 26 ottobre 2026. Stato: design proposto, in attesa di approvazione; non autorizza implementazione, creazione account o invii reali.

## Obiettivo

Ricevere il menu quotidiano anche senza riaprire l'app per aggiornarne la pianificazione locale. L'app gestisce preferenze e iscrizioni; il backend costruisce il menu e invia ai topic FCM.

Prerequisito: consegna verificata del [design aggiornamenti](./2026-10-26-dependency-upgrade-design.md), in particolare Capacitor 8 e API pubblica compatibile. La ricerca originale è nell'[analisi](../../analysis/2026-10-26-upgrades-and-push.md).

## Decisioni confermate dall'utente

- Una notifica per scuola, senza riepilogo cumulativo.
- Conservare le opzioni oggi / domani ricevuto oggi; nessun menu di ieri.
- Conservare tutti gli orari con minuti 00, 10, 20, 30, 40, 50.
- Un solo job cron-job.org gratuito ogni 10 minuti; backend su Vercel, senza cambio piano a pagamento.
- Android minimo 7/API 24, Angular 21, Ionic 8 e Capacitor 8.

## Approcci considerati e architettura scelta

A. Topic con iscrizioni dal dispositivo e payload uguale per scuola: soluzione proposta nel confronto e coerente con la scelta di semplicità/un avviso per scuola. Usare `@capacitor-firebase/messaging` 8.x e Firebase Admin nel backend.

B. Plugin ufficiale Capacitor con iscrizioni aggiornate sul server: richiede endpoint dispositivi e gestione token/preferenze; non aggiunge un beneficio necessario al requisito scelto.

C. Invio diretto per dispositivo con riepilogo: richiede archivio utenti/token e payload individuali, escluso dalla scelta di una notifica per scuola.

Lo scheduler resta separato dalla logica: cron-job.org esegue solo una chiamata HTTP autenticata. QStash e un Worker Cloudflare sono stati confrontati; l'utente ha scelto cron-job.org. I canali Android regolano suono/visualizzazione e non corrispondono ai topic FCM.

## Proposte del progettista da approvare con questo documento

- Usare Firebase anche per un piccolo registro tecnico Firestore Standard nel piano Spark gratuito; nessun archivio utenti o token.
- Nessun avviso nei giorni senza menu, compresi weekend/festivi senza eventi. Un errore Calendar è invece un guasto da ritentare e segnalare.
- Non reinviare modifiche del menu dopo che lo slot è stato servito; restano consultabili aggiornando l'app. Niente avviso “apri l'app per aggiornare i dati”, legato alla vecchia pianificazione.
- Recuperare slot persi entro 30 minuti; messaggi consegnabili fino a 60 minuti dall'orario nominale e comunque non oltre la fine del giorno del menu.
- In foreground mostrare un breve avviso in-app apribile; in background usare la notifica Android nativa. Non creare nuove notifiche locali per mostrare le push.
- Android in ambito; il browser continua a consultare menu e preferenze senza chiedere permessi FCM. iOS/Web push non inclusi.

## Contratti di dati

### Preferenze locali

Conservare `myCanteens`, `settings`, nomi e colori. `notificationsDay=0` significa menu di oggi; `=1` significa menu di domani ricevuto oggi. L'orario resta globale per tutte le scuole, come adesso. Il flag notifications per scuola si combina con l'interruttore globale.

Aggiungere solo stato tecnico separato: versione della migrazione locale, topic confermati per l'installazione/token corrente e stato di sincronizzazione. Non inviare preferenze, nomi personalizzati o token al backend.

### Topic

Formato: `menu_v1_<ambiente>_s<schoolId>_h<HHmm>_d<offset>`, dove:
- ambiente è `prod` oppure `test`, fissato dalla build/deployment e mai passato liberamente da un client al cron;
- schoolId è l'id stabile del catalogo backend;
- HHmm è l'orario Europe/Rome, con zero iniziale e minuti multipli di 10;
- offset è 0 oppure 1, con la semantica confermata.

Esempio: `menu_v1_prod_s1_h1230_d1` riceve alle 12:30 di oggi il menu di domani della scuola 1. I topic non contengono la data del calendario, quindi non richiedono iscrizioni quotidiane. Usare la stessa funzione pura e fixture di contratto nei due repository, senza creare un nuovo pacchetto condiviso.

Non esiste un registro degli iscritti lato server: il backend invia alle combinazioni di scuola/slot/offset supportate anche se un topic non ha iscritti. Nessun limite del progetto dipende dal numero di dispositivi. Topic e menu sono informazioni pubbliche, non autorizzazioni.

### Payload

Inviare con Firebase Admin un messaggio notification+data:
- titolo: `Menu <nome canonico scuola>`;
- corpo: data del menu in italiano e piatti in testo semplice;
- data: `schemaVersion=1`, schoolId, menuDate ISO locale YYYY-MM-DD e identificatore stabile della consegna, tutti valori stringa;
- canale Android `school_menus_v1`, icona bianca su trasparente e suono bubble esistente, se valido;
- tag Android stabile per scuola+menuDate, per sostituire visualizzazioni duplicate dello stesso menu.

La notifica non usa i nomi personalizzati locali perché è comune a tutti gli iscritti. Il payload completo serializzato deve restare entro 2.048 byte UTF-8, limite topic documentato: troncare piatti e nomi lunghi senza dividere caratteri Unicode, mantenendo scuola, data e invito ad aprire il menu. Niente menu completo duplicato nei data. Non usare una collapse key comune a scuole diverse, che rischierebbe di eliminarne una quando il dispositivo è offline.

Il click apre la pagina esistente canteen-menu con schoolId/menuDate validati. La pagina seleziona/evidenzia la data se presente; se manca dai dati disponibili mostra il menu della scuola e un messaggio, senza eccezioni. Attendere bootstrap/storage/router prima della navigazione da avvio a freddo. Non ricreare una scuola rimossa dall'utente.

## App: attivazione e riconciliazione

Inizializzare il servizio una sola volta all'avvio nativo dopo piattaforma e storage pronti; non dipendere dalla sola visita alla tab delle preferenze. Collegarlo a impostazioni/scuole e al rinnovo token; riconciliare anche al ritorno in foreground. Registrare i listener una sola volta e serializzare le operazioni: una modifica rapida non deve applicare uno stato vecchio dopo quello nuovo.

Il set desiderato è vuoto se notifiche globali spente, permesso negato o nessuna scuola abilitata. Altrimenti comprende un topic per scuola abilitata per l'orario/giorno salvati. Rimuovere prima i topic confermati non più desiderati, poi aggiungere i nuovi; registrare il risultato solo dopo ciascun successo. Se il token cambia, riapplicare l'intero set desiderato. Aggiunte/rimozioni devono essere idempotenti.

Impostazioni desiderate e stato effettivo sono distinti. Mostrare attive solo dopo permesso e sincronizzazione riusciti; mostrare “attivazione in attesa”, “aggiornamento in attesa” o “permesso negato” quando necessario. Off-line si salvano le preferenze e si riprova alla connessione/riapertura; avvisare che le vecchie iscrizioni possono restare attive fino alla sincronizzazione. Non richiedere il permesso automaticamente se l'utente ha già disabilitato le notifiche; dopo un diniego non ripetere prompt ad ogni riapertura.

Per interruttori rapidi o cancellazione scuola, le notifiche già affidate a FCM possono arrivare comunque. In foreground validare scuola e preferenze correnti prima dell'avviso; in background non promettere filtraggio JavaScript di una notifica già consegnata al sistema.

### Transizione dalle notifiche locali

Al primo avvio nativo della nuova versione, anche se le notifiche globali sono spente o non ci sono scuole abilitate, cancellare e attendere la cancellazione di tutti gli avvisi locali pendenti della vecchia app, incluso quello finale. Eseguire questa pulizia prima di qualsiasi iscrizione push. Solo dopo il successo scrivere il marker di migrazione e, se le preferenze lo richiedono, procedere all'attivazione FCM. Se la cancellazione fallisce, non iscrivere ai topic e mostrare attivazione in attesa; ritentare senza segnare la migrazione come conclusa.

Da questa versione non programmare più notifiche locali, neppure come fallback quando FCM non è pronto. Se il permesso o la rete mancano, l'utente conserva le preferenze ma vede lo stato effettivo e può consultare i menu. È possibile un intervallo senza avvisi durante l'attivazione; non dichiarare che le push siano attive prima del successo.

Conservare `@capacitor/local-notifications` 8.x solo per la pulizia: anche chi aggiorna saltando release deve poter cancellare i vecchi avvisi. Non basta rimuovere la dipendenza per cancellarli. Rimuovere il permesso SCHEDULE_EXACT_ALARM dell'app quando non serve più, verificando il manifest risultante; mantenere POST_NOTIFICATIONS per Android 13+.

## Backend: menu giornaliero

Riutilizzare la configurazione scuole estratta nel primo progetto. Aggiungere una funzione server per ottenere il menu di una scuola e una data, separata dal GET pubblico esistente.

Interrogare Google Calendar con singleEvents=true, intervallo timeMin/timeMax corrispondente al giorno Europe/Rome, timeZone esplicito e paginazione. Includere ricorrenze ed eccezioni risolte dal provider, escludere annullati, gestire summary mancante e unire i piatti dei più eventi dello stesso giorno nell'ordine deterministico start/id. Per eventi all-day usare date; per eventuali dateTime ricondurre l'inizio a Europe/Rome, senza includere due volte eventi a cavallo di mezzanotte.

Non copiare l'espansione RRule imperfetta del client nel server e non cambiare il formato dell'API usata dalle vecchie app. Scaricare ogni combinazione scuola/data una volta per invocazione; cache del job deliberatamente separata dalla cache pubblica di un'ora, per evitare menu obsoleti. Timeout e stato Calendar non riuscito non equivalgono a menu assente.

## Backend: cron e recupero

Nuovo endpoint POST server Node, per esempio `/api/notifications/dispatch`, senza cache. Autenticazione obbligatoria con segreto casuale nell'header Authorization; negare prima di accedere a Firestore/Calendar/FCM. cron-job.org va configurato con `*/10 * * * *`; un solo job, avvisi di errore/disattivazione abilitati. Il backend usa l'orologio server e Europe/Rome, non un now/topic arbitrario ricevuto via HTTP.

Per ogni invocazione:
1. Se invii sospesi da configurazione, rispondere con stato sospeso e non creare consegne.
2. Risolvere slot nominali multipli di 10 minuti già trascorsi, la cui età reale sia fra 0 e 30 minuti inclusi. Considerare anche la data locale precedente quando si attraversa mezzanotte.
3. Per ciascuno slot, scuola e offset 0/1, determinare la data-menu a partire dalla data locale di ricezione. Riutilizzare la chiave stabile e saltare le combinazioni concluse.
4. Preparare il menu, acquisire il diritto di invio in modo atomico e inviare soltanto i casi non già serviti; nessun invio se il menu è assente.
5. Registrare gli esiti per singola combinazione; un errore di una scuola non blocca le altre.
6. Rispondere con conteggi e identificativo esecuzione, senza credenziali o token.

Nel cambio ora autunnale servire al massimo una volta lo stesso orario locale per scuola/offset; la chiave include data locale+HHmm, non distingue le due occorrenze. Nell'ora primaverile saltata, nessun recupero artificiale di orari mai esistiti. I test devono includere mezzanotte, fine anno e i due cambi ora.

Ogni tentativo può consegnare fino al minore fra slot nominale+60 minuti e fine del giorno del menu; calcolare il TTL residuo all'invio, mai ricominciare da 60 minuti durante un recupero. Se scaduto, chiudere senza inviare.

Impostare un budget effettivo inferiore sia al timeout del piano Vercel sia ai 30 secondi di cron-job.org, con margine per registrare esiti/rispondere; obiettivo massimo 25 secondi se il piano lo permette. Non avviare lavoro asincrono non atteso dopo aver risposto. Le combinazioni non iniziate restano recuperabili al tick successivo. Se la configurazione corrente non può completare il lavoro minimo nei limiti, segnalarlo prima di attivare il servizio, senza cambiare piano automaticamente.

## Persistenza minima e duplicati

Proposta tecnica: Firestore Standard, database gratuito del progetto Firebase Spark, accessibile solo dal backend Admin. Security Rules negano accesso diretto ai client; service account con capacità minime per FCM e archivio. Un progetto esistente si riusa solo se ambiente, proprietà e quote sono adatti; altrimenti un progetto dedicato gratuito. Non leggere o inserire credenziali nei documenti.

Una consegna è identificata da ambiente+schoolId+data locale ricezione+HHmm+offset+menuDate. Il registro conserva solo identificatori tecnici, stato, tempi/tentativi, owner del claim, lease e messageId FCM quando disponibile. Nessun dato personale, corpo menu o token.

Il claim deve essere transazionale e vincolato al proprietario per impedirne il doppio invio o la sovrascrittura dell'esito da worker concorrenti. Non invocare FCM dentro una callback Firestore transazionale: può essere rieseguita.

Stati concettuali:
- SENT: FCM ha accettato il messaggio, non significa consegna al dispositivo; terminale.
- NO_MENU / EXPIRED / FAILED: terminali per lo slot.
- RETRYABLE: guasto sicuro prima dell'accettazione FCM; ritentabile nei 30 minuti, rispettando Retry-After e massimo 4 tentativi.
- CLAIMED: invio acquisito, lease massimo 60 secondi, non acquisibile da un concorrente.
- UNKNOWN: esito FCM incerto o claim scaduto dopo arresto; non reinviare automaticamente, per privilegiare l'assenza di duplicati. Loggare per verifica operativa.

Nessuna garanzia exactly-once fra Firestore e FCM. Un arresto nella finestra fra claim e registrazione esito può perdere un avviso; la policy UNKNOWN rende esplicito questo compromesso. Errori di persistenza impediscono nuovi invii; non proseguire alla cieca.

Conservare il registro per 7 giorni e cancellare i record scaduti con una piccola pulizia limitata nello stesso job, senza TTL gestito. La cancellazione TTL Firestore richiede billing e non rientra nella scelta gratuita. Non abilitare Cloud Functions, Scheduler Google, backup/PITR o Blaze.

Con 2 scuole nel catalogo attuale, 144 slot/giorno e 2 offset ci sono al massimo 576 combinazioni/giorno prima di retry e cleanup; le letture includono anche i controlli di recupero. Misurare con dry-run l'uso effettivo e confrontarlo con quote Spark correnti (50.000 letture, 20.000 scritture e 20.000 cancellazioni giornaliere; 1 GiB). Le quote non costituiscono una garanzia illimitata: errori/quota esaurita sospendono gli invii interessati e vengono segnalati, senza passaggio a pagamento.

## Configurazione, test e attivazione

- Configurazione server proposta: GOOGLE_CALENDAR_API_KEY, FIREBASE_SERVICE_ACCOUNT_JSON, NOTIFICATIONS_CRON_SECRET, PUSH_ENVIRONMENT e PUSH_SENDING_ENABLED. Nomi adattabili al primo piano, nessun valore reale nei file versionati.
- Build app e backend devono corrispondere allo stesso progetto/ambiente Firebase; google-services.json Android corretto per applicationId. Nessun account reale richiesto per scrivere test.
- Emulatore Firestore e adapter FCM finto per prove automatiche; l'emulatore non verifica la consegna push reale.
- Modalità dry-run autenticata: calcola destinatari logici/menu/payload senza claim definitivi né invii, non può scegliere liberamente date/topic di produzione.
- Test e produzione separati per progetto quando possibile; in ogni caso topic/registro separati, mai test che inviino ai topic prod.
- Attivare invii reali soltanto dopo backend verificato, app predisposta, prove end-to-end su ambiente test e configurazione controllata. Lasciare un interruttore server per sospenderli.
- Nessuna azione su account, credenziali, cron reale, deploy o Play Store è stata eseguita in questa fase documentale.

## Accettazione e limiti dichiarati

Contratti topic/data identici nei due repository; scuole multiple e nessun riepilogo. Preferenze e dati preservati nell'aggiornamento in-place. Nessuna nuova schedule locale. Iscrizioni corrette dopo cambio scuola/orario/giorno, disattivazione, rinnovo token, rete assente e permessi negati.

Cron duplicato/concorrenza non ripete invii conclusi; un guasto Calendar non manda “menu assente” e non blocca altre scuole; UNKNOWN non viene reinviato. Provare payload Unicode/lunghi, ricorrenze/eccezioni/cancellazioni, cache, recupero entro e oltre 30 minuti, TTL, cambio ora, timeout, quota archivio e credenziali errate.

Verificare su Android 7 e Android 13+ con Google Play Services, almeno due dispositivi/scuole: foreground, background, app terminata normalmente, riavvio, click a freddo e aggiornamento dalla release attuale. Force-stop di sistema, dispositivi senza servizi Google, offline e policy batteria possono impedire o ritardare la consegna: niente garanzia di puntualità assoluta. Dati menu consultabili anche senza push.

Consegna separata: test automatici, prove servizi reali, prova dispositivo e accettazione. Review finale intera modifica con final_reviewer, SHA di entrambi i repository e procedura per sospendere gli invii. Il rollback app non deve riattivare pianificazioni locali in parallelo a iscrizioni push esistenti; preferire una release correttiva e sospendere gli invii durante interventi incompatibili.

## Prerequisiti esterni ancora da verificare nell'esecuzione

Progetto Firebase e permessi del proprietario, piano/configurazione Vercel effettivi, disponibilità credenziali server, possibilità di usare il database gratuito e cron-job.org, accesso signing/dispositivi. Sono gate di attivazione da rendere eseguibili nel piano, non autorizzazioni presunte a creare risorse.

## Fonti verificate

- [Capawesome Messaging](https://capawesome.io/docs/sdks/capacitor/firebase/cloud-messaging/).
- [FCM topic](https://firebase.google.com/docs/cloud-messaging/topic-messaging), [ricezione Android](https://firebase.google.com/docs/cloud-messaging/android/receive-messages), [limiti/errori payload](https://firebase.google.com/docs/cloud-messaging/error-codes).
- [Firebase Spark e FCM](https://firebase.google.com/pricing), [quote Firestore e funzioni a pagamento](https://firebase.google.com/docs/firestore/quotas), [transazioni](https://firebase.google.com/docs/firestore/manage-data/transactions).
- [cron-job.org limiti](https://cron-job.org/en/faq/).
