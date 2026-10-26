# Design: notifiche push per scuola

Data: 26 ottobre 2026. Stato: design approvato dall'utente nella conversazione del 26 ottobre 2026. Approvazione alla scrittura del piano esecutivo; implementazione, creazione account e invii reali non iniziati.

## Obiettivo

Ricevere il menu quotidiano anche senza riaprire l'app per aggiornarne la pianificazione locale. L'app gestisce preferenze e iscrizioni; il backend costruisce il menu e invia ai topic FCM.

Prerequisito: consegna verificata del [design aggiornamenti](./2026-10-26-dependency-upgrade-design.md), in particolare Capacitor 8 e API pubblica compatibile. La ricerca originale è nell'[analisi](../../analysis/2026-10-26-upgrades-and-push.md).

## Decisioni confermate dall'utente

- Una notifica per scuola, senza riepilogo cumulativo.
- Conservare le opzioni oggi / domani ricevuto oggi; nessun menu di ieri.
- Conservare tutti gli orari con minuti 00, 10, 20, 30, 40, 50.
- Un solo job cron-job.org gratuito ogni 10 minuti; backend su Vercel, senza cambio piano a pagamento.
- Android minimo 7/API 24, Angular 21, Ionic 8 e Capacitor 8.
- Conservare gli avvisi locali per chi aggiorna senza aprire l'app. Nessuna cancellazione all'aggiornamento o prima del consenso.
- Al primo avvio una modale spiega il passaggio alle push e il vantaggio di menu più aggiornati; l'utente autorizza il nuovo sistema.
- Rivedere icona dedicata, formattazione e leggibilità delle notifiche.
- Firestore accettato con verifica dei limiti gratuiti Firebase; recupero job entro 30 minuti e avviso in-app in foreground confermati.
- Quando finiscono i dati futuri, inviare un solo avviso all'inizio del periodo di esaurimento; riprendere automaticamente quando vengono pubblicati nuovi menu.
- Se l'utente rimanda o non autorizza le push, mantenere il sistema locale completo, inclusa la ripianificazione. Il passaggio alle push resta disponibile nelle impostazioni.

## Approcci considerati e architettura scelta

A. Topic con iscrizioni dal dispositivo e payload uguale per scuola: soluzione proposta nel confronto e coerente con la scelta di semplicità/un avviso per scuola. Usare `@capacitor-firebase/messaging` 8.x e Firebase Admin nel backend.

B. Plugin ufficiale Capacitor con iscrizioni aggiornate sul server: richiede endpoint dispositivi e gestione token/preferenze; non aggiunge un beneficio necessario al requisito scelto.

C. Invio diretto per dispositivo con riepilogo: richiede archivio utenti/token e payload individuali, escluso dalla scelta di una notifica per scuola.

Lo scheduler resta separato dalla logica: cron-job.org esegue solo una chiamata HTTP autenticata. QStash e un Worker Cloudflare sono stati confrontati; l'utente ha scelto cron-job.org. I canali Android regolano suono/visualizzazione e non corrispondono ai topic FCM.

## Dettagli proposti dal progettista

- Firestore Standard nel piano Spark gratuito conserva solo dati tecnici, senza archivio utenti/token.
- Nessun avviso per un singolo giorno vuoto se ci sono menu successivi; l'esaurimento confermato genera il warning una tantum. Un errore Calendar non è esaurimento.
- Non reinviare modifiche del menu dopo che lo slot è stato servito; restano consultabili aggiornando l'app. Nelle push sostituire il vecchio avviso “apri l'app per aggiornare” con il messaggio di esaurimento/ripresa automatica.
- Messaggi consegnabili fino a 60 minuti dall'orario nominale e comunque non oltre la fine del giorno del menu; recupero job entro 30 minuti confermato.
- In foreground avviso in-app apribile; in background notifica Android nativa. Non creare notifiche locali per visualizzare push: il vecchio sistema locale ha una funzione distinta durante la transizione.
- Android in ambito; il browser continua a consultare menu e preferenze senza chiedere permessi FCM. iOS/Web push non inclusi.

Decisione confermata: “Non ora”, chiusura della modale e mancata autorizzazione lasciano attivo il sistema locale completo. Non si tratta della sola conservazione degli avvisi pendenti: nuove impostazioni, scuole e menu continuano ad aggiornare la pianificazione locale secondo il comportamento esistente. Dalle impostazioni si può avviare successivamente il passaggio alle push. Restano valide le limitazioni dei permessi Android.

## Contratti di dati

### Preferenze locali

Conservare `myCanteens`, `settings`, nomi e colori. `notificationsDay=0` significa menu di oggi; `=1` significa menu di domani ricevuto oggi. L'orario resta globale per tutte le scuole, come adesso. Il flag notifications per scuola si combina con l'interruttore globale.

Aggiungere solo stato tecnico separato: modale presentata, consenso push, fase di migrazione, topic confermati per l'installazione/token corrente e stato di sincronizzazione. “Modale vista” e “push attive” sono distinti. Non inviare preferenze, nomi personalizzati o token al backend.

Il sistema effettivo iniziale è LOCAL e resta tale fino al completamento verificato della transizione. Il solo consenso non equivale allo stato PUSH. In LOCAL lavora il servizio locale esistente, inclusa la sua notifica finale, senza iscrizioni push; in PUSH lavorano i topic e il servizio locale non pianifica più. Durante MIGRATING serializzare gli aggiornamenti e conservare le preferenze più recenti. Dopo una migrazione PUSH conclusa, un errore di rete/permesso non riattiva automaticamente il pianificatore locale: mantenere uno stato di errore/attesa esplicito per evitare duplicati. Non aggiungere un selettore di ritorno PUSH→LOCAL non richiesto.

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
- data: `schemaVersion=1`, `kind=MENU|NO_FUTURE_MENU`, schoolId, menuDate ISO locale YYYY-MM-DD e identificatore stabile della consegna, tutti valori stringa;
- canale Android `school_menus_v1`, icona bianca su trasparente e suono bubble esistente, se valido;
- tag Android stabile per scuola+menuDate, per sostituire visualizzazioni duplicate dello stesso menu.

La notifica non usa i nomi personalizzati locali perché è comune a tutti gli iscritti. Il payload completo serializzato deve restare entro 2.048 byte UTF-8, limite topic documentato: troncare piatti e nomi lunghi senza dividere caratteri Unicode, mantenendo scuola, data e invito ad aprire il menu. Niente menu completo duplicato nei data. Non usare una collapse key comune a scuole diverse, che rischierebbe di eliminarne una quando il dispositivo è offline.

Il click apre la pagina esistente canteen-menu con schoolId/menuDate validati. La pagina seleziona/evidenzia la data se presente; se manca dai dati disponibili mostra il menu della scuola e un messaggio, senza eccezioni. Attendere bootstrap/storage/router prima della navigazione da avvio a freddo. Non ricreare una scuola rimossa dall'utente.

### Aspetto delle notifiche

Usare una piccola icona riconoscibile di mensa/piatto-posate, monocromatica bianca su trasparente per la status bar. Verificare `android/app/src/main/res/drawable/notification.png` prima di riusarlo o ridisegnarlo come risorsa Android; conservare la vecchia risorsa e il suo identificatore per gli avvisi pendenti. Accento coerente con l'app (#0fa3b1); non usare l'icona launcher colorata come small icon.

Titolo breve con scuola, data visibile e piatti separati da righe, senza `**` Markdown letterali. Prevedere testo espanso leggibile e un'anteprima compatta sensata con stile standard Android; la resa dipende anche da Android/OEM. Il warning senza dati usa la stessa identità ed è distinguibile dal menu. Conservare il suono bubble e rispettare silenziamenti/preferenze del canale Android. Non creare nuovi canali per aggirare scelte dell'utente.

Verificare espansione, più scuole, lock screen, tema chiaro/scuro e font grandi su Android 7 e 13+. Il disegno preciso dell'icona sarà soggetto a revisione visiva durante l'implementazione, senza nuova libreria grafica. Gli avvisi locali già programmati conservano il testo originale: nessuna promessa di riscriverli senza aprire l'app.

## App: attivazione e riconciliazione

Inizializzare il servizio una sola volta all'avvio nativo dopo piattaforma e storage pronti; non dipendere dalla sola visita alla tab delle preferenze. Collegarlo a impostazioni/scuole e al rinnovo token; riconciliare anche al ritorno in foreground. Registrare i listener una sola volta e serializzare le operazioni: una modifica rapida non deve applicare uno stato vecchio dopo quello nuovo.

Il set push desiderato è vuoto fino al consenso esplicito al nuovo sistema, oppure se notifiche globali spente, permesso negato o nessuna scuola abilitata. Non ottenere token né attivare iscrizioni prima del consenso; configurare l'auto-inizializzazione FCM di conseguenza. Dopo il consenso comprende un topic per scuola abilitata per l'orario/giorno salvati. Rimuovere prima i topic confermati non più desiderati, poi aggiungere i nuovi; registrare il risultato solo dopo ciascun successo. Se il token cambia, riapplicare l'intero set desiderato. Aggiunte/rimozioni devono essere idempotenti.

Impostazioni desiderate e stato effettivo sono distinti. Mostrare attive solo dopo permesso e sincronizzazione riusciti; mostrare “attivazione in attesa”, “aggiornamento in attesa” o “permesso negato” quando necessario. Off-line si salvano le preferenze e si riprova alla connessione/riapertura; avvisare che le vecchie iscrizioni possono restare attive fino alla sincronizzazione. Non richiedere il permesso automaticamente se l'utente ha già disabilitato le notifiche; dopo un diniego non ripetere prompt ad ogni riapertura.

Per interruttori rapidi o cancellazione scuola, le notifiche già affidate a FCM possono arrivare comunque. In foreground validare scuola e preferenze correnti prima dell'avviso; in background non promettere filtraggio JavaScript di una notifica già consegnata al sistema.

### Transizione dalle notifiche locali

L'aggiornamento del pacchetto non deve cancellare gli avvisi locali pendenti né attivare push. Conservare identificatori di allarmi, receiver, risorse, dati e permessi necessari alla consegna senza avvio dell'app. La compatibilità fra plugin locale 5.0.6 e la precisa release 8 scelta va verificata nel codice nativo e con un aggiornamento firmato in-place; includere il riavvio del telefono prima del primo avvio dell'app. Se serve un adattamento nativo di compatibilità, rientra nella migrazione. La sola presenza della dipendenza npm non dimostra continuità.

Al primo avvio, prima di cancellazioni o iscrizioni, presentare una modale Ionic accessibile. Testo proposto: “Le notifiche possono ora arrivare direttamente dal servizio, usando i menu disponibili al momento dell'invio. Così saranno più aggiornate e non dovrai riaprire l'app per rinnovarle. Se scegli Non ora continuerai a usare le notifiche locali; potrai attivare le push dalle impostazioni.” Azioni “Attiva le notifiche push” e “Non ora”; la chiusura non vale consenso. Registrare separatamente presentazione e autorizzazione. Dopo averla mostrata una volta, rendere l'attivazione raggiungibile dalle impostazioni senza riproporre la modale ad ogni avvio.

Distinguere consenso nell'app e permesso Android: POST_NOTIFICATIONS è comune a locali e push, non esiste un permesso Android separato per le sole push. Il dialogo di sistema compare solo se necessario; se il permesso è già concesso resta il consenso della modale. Un diniego o una revoca di sistema può impedire anche gli avvisi locali.

Non cancellare il vecchio programma prima del consenso né durante un errore di attivazione. Il passaggio è concluso solo dopo permesso valido, token/iscrizioni riusciti, cancellazione confermata degli avvisi locali e stato salvato. Le operazioni non sono una transazione unica: usare un piccolo journal delle fasi/topic confermati per ripresa o rollback delle iscrizioni parziali; congelare la ripianificazione locale durante il passaggio. Ridurre e verificare la breve finestra di sovrapposizione; in regime stabile un solo sistema deve essere attivo. Se la transizione fallisce, rimuovere/ritentare la rimozione delle iscrizioni parziali prima di riattivare la ripianificazione locale, preservare/ripristinare il programma locale e non dichiarare le push attive. Uno stato di cleanup incerto resta visibile e non avvia due pianificatori concorrenti.

Quando la migrazione alle push è conclusa, non generare nuove notifiche locali né usarle per visualizzare push. Non rimuovere il plugin locale 8, i receiver o il permesso SCHEDULE_EXACT_ALARM dal pacchetto finché la continuità del vecchio sistema resta un requisito. Per chi è già migrato non pianificare allarmi né chiedere nuovi permessi allarmi. Conservare POST_NOTIFICATIONS per Android 13+.

## Backend: menu giornaliero

Riutilizzare la configurazione scuole estratta nel primo progetto. Aggiungere una funzione server per ottenere il menu di una scuola e una data, separata dal GET pubblico esistente.

Interrogare Google Calendar con singleEvents=true, intervallo timeMin/timeMax corrispondente al giorno Europe/Rome, timeZone esplicito e paginazione. Includere ricorrenze ed eccezioni risolte dal provider, escludere annullati, gestire summary mancante e unire i piatti dei più eventi dello stesso giorno nell'ordine deterministico start/id. Per eventi all-day usare date; per eventuali dateTime ricondurre l'inizio a Europe/Rome, senza includere due volte eventi a cavallo di mezzanotte.

Non copiare l'espansione RRule imperfetta del client nel server e non cambiare il formato dell'API usata dalle vecchie app. Scaricare ogni combinazione scuola/data una volta per invocazione; cache del job deliberatamente separata dalla cache pubblica di un'ora, per evitare menu obsoleti. Timeout e stato Calendar non riuscito non equivalgono a menu assente.

### Fine dei dati e avviso una tantum

Un giorno senza menu non basta a dichiarare conclusi i dati. Quando manca il menu di riferimento, cercare il prossimo evento-menu valido dalla data di riferimento in avanti, con ricorrenze risolte e paginazione completa. Non usare un orizzonte arbitrario di 7/30/365 giorni per dichiarare assente il futuro. Se esiste un menu successivo, anche dopo una lunga pausa, niente warning; weekend con dati di lunedì non è esaurimento. Errori, timeout o ricerca incompleta producono stato sconosciuto, mai un annuncio di fine dati.

Al primo giorno di riferimento oltre l'ultimo menu, senza eventi-menu successivi, inviare una sola volta all'orario scelto: “Non ci sono menu disponibili per i prossimi giorni. Gli invii riprenderanno automaticamente all'orario scelto quando saranno pubblicati nuovi menu.” Con d1 il warning arriva il giorno prima del primo giorno senza dati. Se il nuovo backend parte con calendario già esaurito, il primo slot osservato idoneo inaugura il periodo: non si può inviare retroattivamente nel primo giorno storico.

Conservare uno stato per ambiente+scuola+HHmm+offset con id del periodo di esaurimento ed esito del warning, distinto dal registro giornaliero e non soggetto alla pulizia dopo 7 giorni. Claim/esito devono essere atomici rispetto a cron concorrenti. Un warning accettato da FCM non si ripete nei giorni seguenti; UNKNOWN non viene reinviato alla cieca. La cancellazione dei vecchi log e un deploy non devono riarmarlo.

Continuare a controllare i calendari durante l'esaurimento. Nuovi menu utilizzabili riarmano lo stato per un eventuale prossimo esaurimento e fanno riprendere gli invii ordinari all'orario scelto, senza aprire l'app. Eventi aggiunti soltanto nel passato non riarmano l'avviso; recuperi di slot arretrati non possono azzerare uno stato più recente.

La notifica una tantum è per canale e periodo, non per dispositivo: chi si iscrive dopo non riceve retroattivamente quella push. Il numero di utenti non produce nuove letture Firestore. Il warning ha `kind=NO_FUTURE_MENU`, scuola/data di riferimento ed identità distinta dal menu; il click apre la scuola e lo stato di dati esauriti.

## Backend: cron e recupero

Nuovo endpoint POST server Node, per esempio `/api/notifications/dispatch`, senza cache. Autenticazione obbligatoria con segreto casuale nell'header Authorization; negare prima di accedere a Firestore/Calendar/FCM. cron-job.org va configurato con `*/10 * * * *`; un solo job, avvisi di errore/disattivazione abilitati. Il backend usa l'orologio server e Europe/Rome, non un now/topic arbitrario ricevuto via HTTP.

Per ogni invocazione:
1. Se invii sospesi da configurazione, rispondere con stato sospeso e non creare consegne.
2. Risolvere slot nominali multipli di 10 minuti già trascorsi, la cui età reale sia fra 0 e 30 minuti inclusi. Considerare anche la data locale precedente quando si attraversa mezzanotte.
3. Per ciascuno slot, scuola e offset 0/1, determinare la data-menu a partire dalla data locale di ricezione. Riutilizzare la chiave stabile e saltare le combinazioni concluse.
4. Preparare il menu o risolvere la disponibilità futura, acquisire il diritto di invio in modo atomico e inviare il menu oppure il primo warning del periodo; saltare le combinazioni concluse. Nessun avviso per un giorno vuoto con futuro disponibile.
5. Registrare gli esiti per singola combinazione; un errore di una scuola non blocca le altre.
6. Rispondere con conteggi e identificativo esecuzione, senza credenziali o token.

Nel cambio ora autunnale servire al massimo una volta lo stesso orario locale per scuola/offset; la chiave include data locale+HHmm, non distingue le due occorrenze. Nell'ora primaverile saltata, nessun recupero artificiale di orari mai esistiti. I test devono includere mezzanotte, fine anno e i due cambi ora.

Ogni tentativo può consegnare fino al minore fra slot nominale+60 minuti e fine del giorno del menu; calcolare il TTL residuo all'invio, mai ricominciare da 60 minuti durante un recupero. Se scaduto, chiudere senza inviare.

Impostare un budget effettivo inferiore sia al timeout del piano Vercel sia ai 30 secondi di cron-job.org, con margine per registrare esiti/rispondere; obiettivo massimo 25 secondi se il piano lo permette. Non avviare lavoro asincrono non atteso dopo aver risposto. Le combinazioni non iniziate restano recuperabili al tick successivo. Se la configurazione corrente non può completare il lavoro minimo nei limiti, segnalarlo prima di attivare il servizio, senza cambiare piano automaticamente.

## Persistenza minima e duplicati

Proposta tecnica: Firestore Standard, database gratuito del progetto Firebase Spark, accessibile solo dal backend Admin. Security Rules negano accesso diretto ai client; service account con capacità minime per FCM e archivio. Un progetto esistente si riusa solo se ambiente, proprietà e quote sono adatti; altrimenti un progetto dedicato gratuito. Non leggere o inserire credenziali nei documenti.

Una consegna è identificata da ambiente+schoolId+data locale ricezione+HHmm+offset+menuDate e tipo messaggio; il warning usa anche l'id stabile del periodo di esaurimento per impedirne la ripetizione nei giorni seguenti. Il registro conserva solo identificatori tecnici, stato, tempi/tentativi, owner del claim, lease e messageId FCM quando disponibile. Lo stato di disponibilità per canale è separato e persistente oltre i 7 giorni dei log. Nessun dato personale, corpo menu o token.

Il claim deve essere transazionale e vincolato al proprietario per impedirne il doppio invio o la sovrascrittura dell'esito da worker concorrenti. Non invocare FCM dentro una callback Firestore transazionale: può essere rieseguita.

Stati concettuali:
- SENT: FCM ha accettato il messaggio, non significa consegna al dispositivo; terminale.
- NO_MENU / EXPIRED / FAILED: terminali per lo slot.
- RETRYABLE: guasto sicuro prima dell'accettazione FCM; ritentabile nei 30 minuti, rispettando Retry-After e massimo 4 tentativi.
- CLAIMED: invio acquisito, lease massimo 60 secondi, non acquisibile da un concorrente.
- UNKNOWN: esito FCM incerto o claim scaduto dopo arresto; non reinviare automaticamente, per privilegiare l'assenza di duplicati. Loggare per verifica operativa.

Nessuna garanzia exactly-once fra Firestore e FCM. Un arresto nella finestra fra claim e registrazione esito può perdere un avviso; la policy UNKNOWN rende esplicito questo compromesso. Errori di persistenza impediscono nuovi invii; non proseguire alla cieca.

Conservare il registro giornaliero per 7 giorni e cancellare i record scaduti con una piccola pulizia limitata nello stesso job, senza TTL gestito. Conservare gli stati di disponibilità finché il canale/scuola esiste, senza azzerare periodicamente il warning. La cancellazione TTL Firestore richiede billing e non rientra nella scelta gratuita. Non abilitare Cloud Functions, Scheduler Google, backup/PITR o Blaze.

Con 2 scuole nel catalogo attuale, 144 slot/giorno e 2 offset ci sono al massimo 576 combinazioni/giorno prima di retry e cleanup; le letture includono anche i controlli di recupero. Misurare con dry-run l'uso effettivo e confrontarlo con quote Spark correnti (50.000 letture, 20.000 scritture e 20.000 cancellazioni giornaliere; 1 GiB). Le quote non costituiscono una garanzia illimitata: errori/quota esaurita sospendono gli invii interessati e vengono segnalati, senza passaggio a pagamento.

Il piano deve includere una tabella di capacità con letture dei log, letture/stati per canale, transazioni/ripetizioni, aggiornamenti esito, retry e pulizia: non contare soltanto i messaggi FCM. Il percorso ordinario ha circa 2.304 controlli di log/giorno se ogni slot è riesaminato quattro volte, più circa 576 controlli degli stati; claim+esito dei 576 invii richiedono circa 1.152 scritture prima di transizioni/errori. Sono stime, da verificare strumentando le operazioni e includendo i retry SDK.

Preferire un progetto Spark dedicato senza billing per evitare concorrenza con quote di altri prodotti/app. Non scrivere se stato/cursore non cambia e non interrogare Firestore per singolo dispositivo. Verificare inoltre egress, spazio indici, quote FCM/Calendar e limiti Vercel con traffico API esistente. Se il carico misurato non rientra con margine nelle quote gratuite, fermare l'attivazione e rivedere il disegno, senza accettare addebiti o upgrade. Le stime non sono una garanzia di gratuità per volumi futuri arbitrari.

## Configurazione, test e attivazione

- Configurazione server proposta: GOOGLE_CALENDAR_API_KEY, FIREBASE_SERVICE_ACCOUNT_JSON, NOTIFICATIONS_CRON_SECRET, PUSH_ENVIRONMENT e PUSH_SENDING_ENABLED. Nomi adattabili al primo piano, nessun valore reale nei file versionati.
- Build app e backend devono corrispondere allo stesso progetto/ambiente Firebase; google-services.json Android corretto per applicationId. Nessun account reale richiesto per scrivere test.
- Emulatore Firestore e adapter FCM finto per prove automatiche; l'emulatore non verifica la consegna push reale.
- Modalità dry-run autenticata: calcola destinatari logici/menu/payload senza claim definitivi né invii, non può scegliere liberamente date/topic di produzione.
- Test e produzione separati per progetto quando possibile; in ogni caso topic/registro separati, mai test che inviino ai topic prod.
- Attivare invii reali soltanto dopo backend verificato, app predisposta, prove end-to-end su ambiente test e configurazione controllata. Lasciare un interruttore server per sospenderli.
- Nessuna azione su account, credenziali, cron reale, deploy o Play Store è stata eseguita in questa fase documentale.

## Accettazione e limiti dichiarati

Contratti topic/data identici nei due repository; scuole multiple e nessun riepilogo. Preferenze e dati preservati nell'aggiornamento in-place. Avvisi locali consegnati anche aggiornando senza aprire l'app; nessuna cancellazione prima del consenso. Modale accessibile una sola volta, consenso distinto dal permesso Android, rinvio/diniego senza adesione implicita. Nessuna nuova schedule locale dopo la migrazione push conclusa. Iscrizioni corrette dopo cambio scuola/orario/giorno, disattivazione, rinnovo token, rete assente e permessi negati.

Provare “Non ora”, chiusura e diniego seguiti da nuove scuole/menu/preferenze: la ripianificazione locale continua e nessun topic è attivo. Provare l'attivazione successiva dalle impostazioni, il fallimento a ogni fase e la chiusura/riapertura durante il passaggio. Dopo PUSH concluso, offline o revoca permesso non riavviano il vecchio pianificatore. Verificare rollback/cleanup delle iscrizioni parziali prima di tornare a LOCAL.

Cron duplicato/concorrenza non ripete invii conclusi; un guasto Calendar non manda “menu assente” e non blocca altre scuole; UNKNOWN non viene reinviato. Provare payload Unicode/lunghi, ricorrenze/eccezioni/cancellazioni, cache, recupero entro e oltre 30 minuti, TTL, cambio ora, timeout, quota archivio e credenziali errate.

Verificare primo warning a fine dati, assenza ripetizioni dopo oltre 7 giorni e dopo deploy, weekend con futuro disponibile, ricerca incompleta, ripresa automatica e successivo nuovo esaurimento. Il recupero arretrato non riarma il warning. Tabella quote con margine e misurazioni comprensive di stati, transazioni, retry e cleanup, non solo conteggio push. Revisione visiva reale di icona e testo in forma compatta/espansa e con accessibilità.

Verificare su Android 7 e Android 13+ con Google Play Services, almeno due dispositivi/scuole: foreground, background, app terminata normalmente, riavvio, click a freddo e aggiornamento dalla release attuale. Force-stop di sistema, dispositivi senza servizi Google, offline e policy batteria possono impedire o ritardare la consegna: niente garanzia di puntualità assoluta. Dati menu consultabili anche senza push.

Consegna separata: test automatici, prove servizi reali, prova dispositivo e accettazione. Review finale intera modifica con final_reviewer, SHA di entrambi i repository e procedura per sospendere gli invii. Il rollback app non deve riattivare pianificazioni locali in parallelo a iscrizioni push esistenti; preferire una release correttiva e sospendere gli invii durante interventi incompatibili.

## Prerequisiti esterni ancora da verificare nell'esecuzione

Progetto Firebase e permessi del proprietario, piano/configurazione Vercel effettivi, disponibilità credenziali server, possibilità di usare il database gratuito e cron-job.org, accesso signing/dispositivi. Sono gate di attivazione da rendere eseguibili nel piano, non autorizzazioni presunte a creare risorse.

## Fonti verificate

- [Capawesome Messaging](https://capawesome.io/docs/sdks/capacitor/firebase/cloud-messaging/).
- [FCM topic](https://firebase.google.com/docs/cloud-messaging/topic-messaging), [ricezione Android](https://firebase.google.com/docs/cloud-messaging/android/receive-messages), [limiti/errori payload](https://firebase.google.com/docs/cloud-messaging/error-codes).
- [Firebase Spark e FCM](https://firebase.google.com/pricing), [quote Firestore e funzioni a pagamento](https://firebase.google.com/docs/firestore/quotas), [transazioni](https://firebase.google.com/docs/firestore/manage-data/transactions).
- [cron-job.org limiti](https://cron-job.org/en/faq/).
- [Permesso notifiche Android](https://developer.android.com/develop/ui/compose/notifications/notification-permission), [notifiche espanse](https://developer.android.com/develop/ui/compose/notifications/expanded), [Calendar events.list](https://developers.google.com/workspace/calendar/api/v3/reference/events/list).
- [Storage notifiche native](https://github.com/ionic-team/capacitor-plugins/blob/main/local-notifications/android/src/main/java/com/capacitorjs/plugins/localnotifications/NotificationStorage.java), [manifest plugin corrente](https://github.com/ionic-team/capacitor-local-notifications/blob/main/android/src/main/AndroidManifest.xml). Queste fonti orientano la verifica: non provano la compatibilità esatta 5.0.6→release 8 scelta.
