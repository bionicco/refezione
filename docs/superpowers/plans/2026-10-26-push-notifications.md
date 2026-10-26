# Notifiche push con continuità locale — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** introdurre push per scuola con consenso esplicito, mantenendo il sistema locale completo per chi rimanda e avvisando una sola volta quando finiscono i menu futuri.

**Architecture:** cron-job.org chiama un endpoint Vercel ogni 10 minuti; il backend risolve menu/slot e usa Firestore per claim ed esaurimento. Nell'app un coordinatore controlla LOCAL→MIGRATING→PUSH: niente cancellazioni prima del consenso, niente due sistemi attivi a regime.

**Tech Stack:** base Angular 21/Ionic 8/Capacitor 8 del piano aggiornamenti; @capacitor-firebase/messaging8; Next 16/Node 24, Firebase Admin, Firestore Standard Spark, cron-job.org; Vitest backend e Jasmine/Karma frontend.

**Spec:** [design push approvato](../specs/2026-10-26-push-notifications-design.md), con [design aggiornamenti](../specs/2026-10-26-dependency-upgrade-design.md).

**Prerequisito:** [piano aggiornamenti](./2026-10-26-dependency-upgrade.md), U1–U6 verificati. Se mancano soltanto risorse esterne, sviluppare/testare le parti indipendenti, ma non dichiarare pronta l'attivazione.

**Stato:** piano scritto il 26 ottobre 2026, da revisionare prima dell'esecuzione; nessuna implementazione svolta dalla stesura.

## Global Constraints

- Una notifica per scuola, senza riepilogo cumulativo.
- Conservare le opzioni oggi / domani ricevuto oggi; nessun menu di ieri.
- Conservare tutti gli orari con minuti 00, 10, 20, 30, 40, 50.
- Un solo job cron-job.org gratuito ogni 10 minuti; backend su Vercel, senza cambio piano a pagamento.
- Android minimo7/API24, Angular 21, Ionic 8 e Capacitor 8; browser consultabile, nessuna Web/iOS push.
- Conservare gli avvisi locali per chi aggiorna senza aprire l'app. Nessuna cancellazione all'aggiornamento o prima del consenso.
- “Non ora” e mancata autorizzazione mantengono sistema locale completo e ripianificazione; passaggio successivo dalle impostazioni.
- Quando finiscono i dati futuri, un solo avviso per canale/periodo; ripresa automatica quando tornano dati.
- Firestore tecnico nel piano gratuito, senza utenti/token; nessun Blaze, Functions, Scheduler Google, TTL gestito o billing.
- Recupero entro 30 minuti; avviso in-app in foreground; notifica Android in background.
- Preservare myCanteens/settings, firme/applicationId e asset/receiver legacy; non eliminare SCHEDULE_EXACT_ALARM dal pacchetto.
- Nessun invio reale, creazione account, deploy o pubblicazione automatica durante l'implementazione senza accesso/istruzioni appropriati.

## Review Focus

1. Chiusura app o crash in ogni fase del consenso/migrazione: nessuna adesione implicita o riattivazione di due pianificatori — P5/P6/P8.
2. Weekend, pause lunghe, ricerca Calendar incompleta e recupero arretrato: non annunciare/riarmare falsamente l'esaurimento — P2/P3/P4.
3. Retry/claim concorrenti, FCM accettato prima di un crash e pulizia dopo 7 giorni: niente reinvio cieco né warning quotidiano — P3/P4/P8.
4. Mezzanotte, cambio ora e offset1: slot, giorno menu e TTL Europe/Rome corretti anche con server in UTC — P1/P4.
5. Token ruotato, preferenze mutate offline, testi Unicode e click a freddo: niente vecchie iscrizioni dichiarate sincronizzate o menu sbagliati — P6/P7.

## Ruoli, unità e ordine

FE/BE, gestione Git e ruoli/modelli sono gli stessi della sezione “Repository, ruoli e ordine” del piano aggiornamenti: rileggere quella sezione prima di ogni dispatch. Usare fork_turns=none e percorsi, implementer gpt-6-sol/medium per sviluppo normale, integrator gpt-6-sol/high per integrazione; final_reviewer gpt-6-sol/high alla fine. Mai installazioni simultanee sullo stesso lockfile. Review circoscritta e commit dopo ogni task; nessun push remoto implicito.

Ordine backend P1→P2→P3→P4, app P5→P6→P7, finale P8 dopo entrambi. P5 può procedere dopo il contratto P1 con porte finte; nessun task modifica file posseduti da un altro agente.

Scelte minori fissate dal piano: date server con Luxon stabile e relativi tipi per conversioni IANA/DST, evitando un algoritmo di timezone fatto a mano; FE conserva date-fns2. Backend Vitest è già disponibile da U2. Firestore emulator/firebase-tools sono strumenti dev; nessun SDK Firestore nel client.

## File Structure

| Area | File da creare/modificare |
| --- | --- |
| Contratti FE | src/app/notifications/push-contract.ts, push-contract.spec.ts e push-contract.fixtures.json |
| Contratti/backend tempo e messaggi | BE src/lib/push/contracts.ts, schedule.ts, message.ts e relativi .test.ts; push-contract.fixtures.json |
| Menu server | BE src/lib/push/menu-source.ts e .test.ts, fixture src/test/fixtures/push-calendar.json; riuso src/lib/canteens.ts da U2 |
| Stato atomico server | BE src/lib/push/firebase.ts, delivery-store.ts e .test.ts; firebase.json, firestore.rules; package*.json |
| Dispatch server | BE src/lib/push/dispatch.ts e .test.ts, fcm-sender.ts e .test.ts; src/app/api/notifications/dispatch/route.ts e route.test.ts |
| Modello/coordinatore FE | src/app/notifications/notification-state.ts, notification-coordinator.ts e .spec.ts |
| Integrazione FE | services/firebase-messaging.service.ts, services/local-notifications.service.ts, notifications.service.ts; app.component.ts, tabs/tabs.page.ts, settings.service.ts, events.service.ts, tab2.page.ts/html |
| UI/click/native FE | pages/canteen-menu/canteen-menu.page.ts/html/scss, notifications/notification-presentation.ts e .spec.ts, capacitor.config.ts e AndroidManifest.xml; nuovi drawable dedicati senza eliminare notification.png |
| Prove e gestione | FE docs/verification/push-results.md, push-capacity.md, docs/operations/push-runbook.md |

Per ogni task gli adapter restano sottili; niente framework generico per workflow/queue, pacchetto condiviso, DB utenti o riscrittura dei servizi estranei.

## P1 — Contratto topic, slot e payload

**Classificazione/ruolo:** standard, implementer.
**Files:** contratti FE/BE, schedule/message backend e test; BE package*.json per firebase-admin/Luxon/tipi; FE tsconfig.spec.json solo se serve import fixture JSON.
**Interfaces**, BE contracts.ts e corrispondenti DTO FE:
- PushEnvironment = 'test' | 'prod'; ReferenceOffset = 0 | 1.
- DueSlot = {deliveryDate: string; hhmm: string; referenceOffset: ReferenceOffset; menuDate: string; nominalAt: Date}.
- Channel = {environment: PushEnvironment; schoolId: number; hhmm: string; referenceOffset: ReferenceOffset}.
- PushData = {schemaVersion:'1'; kind:'MENU'|'NO_FUTURE_MENU'; schoolId:string; menuDate:string; deliveryId:string}.
- buildTopic(channel: Channel): string, identica FE/BE.
- getDueSlots(now: Date): DueSlot[] per offset0/1, età reale inclusa 0..30min; nessuna scuola incorporata.
- buildPushMessage(input: {channel: Channel; slot: DueSlot; kind: PushData['kind']; schoolName: string; foods: string[]; deliveryId: string; now: Date}): Message | null, dove Message è il tipo Firebase Admin. null = TTL scaduto.

- [ ] Scrivere prima fixture JSON uguali nei due repository e test con valori precisi:

~~~ts
expect(buildTopic({environment:'prod',schoolId:1,hhmm:'1230',referenceOffset:1}))
  .toBe('menu_v1_prod_s1_h1230_d1');
// 26/10 ore12:05 Roma: lo slot12:00 offset1 riferisce 27/10.
expect(slot.menuDate).toBe('2026-10-27');
expect(slot.deliveryDate).toBe('2026-10-26');
expect(data.schemaVersion).toBe('1');
expect(Buffer.byteLength(JSON.stringify(message), 'utf8')).toBeLessThanOrEqual(2048);
~~~

  Aggiungere input non validi (id non intero, hhmm2460/1215, offset2, ambiente arbitrario), mezzanotte/fine anno, slot di31min escluso, TTL residuo e caratteri multibyte. Il 29/03/2026 non creare 02:10 Roma inesistente; il 25/10/2026 le due 02:10 hanno stessa chiave locale per la dedup successiva.
- [ ] Run BE npm.cmd test -- src/lib/push/schedule.test.ts src/lib/push/message.test.ts; FE test headless. Atteso fail per funzioni mancanti, poi test del DTO comune.
- [ ] Implementare funzioni pure; Luxon zone Europe/Rome esplicita, mai dipendenza dal fuso del processo. Enumerare istanti reali prima di derivare le etichette locali, evitando normalizzazioni inventate dell'ora saltata.
- [ ] Payload notification+data, titolo scuola, piatti su righe senza Markdown, canale school_menus_v1, tag distinto per kind/scuola/menuDate. Non usare collapse key comune fra scuole. TTL = min(slot+60min, fine menuDate) meno now; il recupero non rinnova la scadenza. Troncamento Unicode sul budget dell'intero payload UTF8, mantenendo dati obbligatori e invito ad aprire il menu.
- [ ] Confrontare i due JSON di fixture dopo il test; non “aggiustare” soltanto uno dei due formati. Run FE test/lint/build e BE test/lint/build; review e commit nei due repository: feat: define school push contracts and Rome schedule.

## P2 — Menu giornaliero e ricerca del futuro reale

**Classificazione/ruolo:** standard, implementer; integrazione se emergono differenze provider.
**Files:** BE menu-source.ts/.test.ts e fixture push-calendar.json; non cambiare GET /api/refezione.
**Interfaces:**
- MenuAvailability = {kind:'MENU'; menuDate:string; foods:string[]} | {kind:'GAP'; menuDate:string; nextMenuDate:string} | {kind:'EXHAUSTED'; menuDate:string}.
- readMenuAvailability(school: CanteenConfig, menuDate: string, options: {signal: AbortSignal}): Promise<MenuAvailability>.
- Guasto/risposta incompleta lancia MenuSourceError con retryable e code; non restituisce EXHAUSTED.

- [ ] Scrivere fixture/test per ricorrenze già espanse, eccezioni, annullamenti, due eventi nel giorno, summary mancante, dateTime a cavallo di mezzanotte, nextPageToken, calendario vuoto valido e risposta malformata.
- [ ] Assertion specifiche: sabato senza menu ma lunedì presente = GAP; prossimo menu dopo oltre 365 giorni = GAP; pagina vuota con nextPageToken non conclude la ricerca; lista esaurita senza eventi validi = EXHAUSTED; timeout/403/ricerca interrotta = MenuSourceError, non EXHAUSTED.
- [ ] Run BE npm.cmd test -- src/lib/push/menu-source.test.ts. Atteso fail iniziale sui simboli e poi sulla differenza pausa/esaurimento.
- [ ] Implementare query del giorno con singleEvents=true, showDeleted=false, timeZone Europe/Rome, timeMin/timeMax ai confini locali, paginazione completa. Ordinare per start/id, filtrare eventi annullati/vuoti e dividere summary con separator della scuola.
- [ ] Se manca il menu del giorno, cercare dal suo inizio in avanti senza timeMax arbitrario, singleEvents=true e orderBy=startTime; fermarsi al primo menu valido o a pagine realmente esaurite. Un evento lungo che inizia prima del giorno non conta due volte. Se finisce il budget, fallire come sconosciuto.
- [ ] Riutilizzare download scuola/data dentro la singola invocazione del dispatcher, senza cache persistente di 1 ora per il job. Non cambiare né duplicare catalogo/chiave dell'API pubblica.
- [ ] Run test P1/P2 e contratto U2, lint/build BE. Review e commit: feat: resolve daily menu and future availability.

## P3 — Firestore: consegne atomiche e warning persistente

**Classificazione/ruolo:** integrazione, integrator.
**Files:** BE firebase.ts, delivery-store.ts/.test.ts, firebase.json, firestore.rules e dev script emulator; FE docs/verification/push-capacity.md come report condiviso.
**Interfaces:**
- createDeliveryStore(db): DeliveryStore; non inizializzare credenziali all'import dei moduli.
- DeliveryStore.observeAndClaim(input: {channel:Channel; slot:DueSlot; availability:MenuAvailability; now:Date; dryRun:boolean}): Promise<ClaimDecision>.
- DeliveryClaim = {claimId:string; ownerId:string; deliveryId:string; kind:PushData['kind']; exhaustionEpoch?:string}.
- ClaimDecision = {decision:'SEND'|'WOULD_SEND'; claim:DeliveryClaim} | {decision:'SKIP'; reason:string}.
- DeliveryStore.finish(claim:DeliveryClaim, outcome: {status:'SENT'; messageId:string} | {status:'RETRYABLE'; retryAt:Date; code:string} | {status:'UNKNOWN'|'FAILED'|'EXPIRED'; code:string}, now:Date): Promise<void>.
- DeliveryStore.cleanup(now: Date, limit: number): Promise<number>: elimina soltanto log scaduti, massimo50 per invocazione.
- Collezioni separate pushDeliveries e pushChannelAvailability. Identificatori hash di chiavi logiche; nessun dato personale.

- [ ] Configurare test unitari + emulator con projectId demo-refezione-push e credenziali finte; vietare esecuzione test contro un progetto reale. Script BE test:firestore = firebase emulators:exec --only firestore --project demo-refezione-push "vitest run src/lib/push/delivery-store.test.ts".
- [ ] Scrivere prima test di concorrenza e memoria oltre 7 giorni:

~~~ts
expect((await Promise.all([store.observeAndClaim(input),store.observeAndClaim(input)]))
  .filter(r => r.decision === 'SEND')).toHaveLength(1);
expect(await store.observeAndClaim(inputEightDaysLater)).toMatchObject({decision:'SKIP'});
expect(await store.observeAndClaim(staleInput)).toMatchObject({decision:'SKIP'});
await expect(store.finish(wrongOwnerClaim, sentOutcome, now)).rejects.toThrow();
~~~

  I valori input sono fixture tipizzate del test con dryRun=false, stesso canale/periodo; prima di inputEightDaysLater eseguire finish SENT e cleanup, senza nuovi menu nel frattempo. staleInput ha menuDate precedente al cursore già salvato; wrongOwnerClaim cambia soltanto ownerId di un claim reale. Aggiungere transazione rieseguita senza invio FCM, lease scaduta→UNKNOWN, retryAt/massimo4tentativi, errore DB senza autorizzazione a inviare, cleanup che non elimina stati canale, dryRun senza scritture.
- [ ] Run BE npm.cmd run test:firestore; atteso fail sui metodi mancanti e sui due claim concorrenti.
- [ ] Implementare claim e aggiornamento del cursore nella stessa transazione. Lease60secondi, owner verificato in finish. SENT/NO_MENU/FAILED/EXPIRED terminali; safe rejection RETRYABLE nei30min e massimo4tentativi; claim scaduto/esito incerto UNKNOWN, niente reinvio automatico. FCM non viene mai chiamato nella callback transazionale.
- [ ] Cursore canale contiene observedMenuDate, osservazione più recente, phase ACTIVE/EXHAUSTED, exhaustionEpoch e warning state/owner. EXHAUSTED iniziale crea epoch stabile; SENT/UNKNOWN del warning ne impedisce nuovi invii. MENU o futuro valido riarmano solo con osservazione non arretrata. Un nuovo giorno vuoto nello stesso periodo non crea nuova epoch.
- [ ] Deduplicare warning su canale+epoch oltre la vita del log; deduplicare MENU su giorno locale+slot+offset+scuola. Lo stesso orario ripetuto al cambio ora deve avere una sola consegna. Pulizia log a7giorni non modifica cursori. Dati solo tecnici, niente copie di corpo menu/token.
- [ ] Deny-all nelle Security Rules per accesso client; Admin usa IAM minimo. Emulator rules test deve provare diniego anonimo/autenticato lato client; se serve @firebase/rules-unit-testing rimane dev, nessun SDK Firestore nell'app. Non trattare Admin emulator come prova delle Rules.
- [ ] Run test P1–P3 + emulator, lint/build. Prima tabella quote include costo di claim/esito, cursori, letture ripetute e retry SDK; non scrivere se lo stato non cambia. Review e commit: feat: persist delivery claims and menu exhaustion episodes.

## P4 — Dispatch autenticato, invio e limiti temporali

**Classificazione/ruolo:** integrazione, integrator.
**Files:** BE dispatch.ts/.test.ts, fcm-sender.ts/.test.ts, route.ts/route.test.ts del nuovo endpoint; .env.example/README; FE docs/operations/push-runbook.md.
**Interfaces:**
- dispatchNotifications(options: {now:Date; environment:PushEnvironment; dryRun:boolean; signal:AbortSignal}, deps: {schools:readonly CanteenConfig[]; store:DeliveryStore; readMenu:typeof readMenuAvailability; send:SendPush}): Promise<DispatchReport>.
- SendPush(message: Message, signal: AbortSignal): Promise<string>; string = messageId accettato.
- PushSendError espone outcome:'RETRYABLE'|'UNKNOWN'|'FAILED', code:string e retryAt?:Date; timeout dopo possibile invio è UNKNOWN, non un rifiuto sicuro.
- DispatchReport: {runId:string; sent:number; skipped:number; retryable:number; unknown:number; failed:number; wouldSend:number; suspended:boolean}; niente token/chiavi.
- POST /api/notifications/dispatch accetta solo {dryRun?:boolean}; body vuoto equivale a {}, massimo1KiB, chiavi extra rifiutate. Rifiuta now/topic/environment arbitrari. runtime nodejs, nessuna cache.

- [ ] Scrivere route test: Authorization mancante/errata→401 senza inizializzare Firebase/fetch; metodo diverso→405; body vuoto consentito, body non valido/chiavi extra→400 e oltre1KiB→413; PUSH_SENDING_ENABLED=false→200 suspended senza claim; dryRun→0 send/0write.
- [ ] Scrivere dispatch test con clock finto: scuola1 fallisce ma scuola2 invia, rerun salta SENT, job a31min non recupera, offset1/mezzanotte corretti, errore Calendar non crea warning, warning UNKNOWN non si ripete, quota DB blocca nuovi invii, Retry-After rispettato e budget raggiunto lascia non iniziati recuperabili.
- [ ] Run BE npm.cmd test -- src/lib/push/dispatch.test.ts src/lib/push/fcm-sender.test.ts src/app/api/notifications/dispatch/route.test.ts. Atteso fail prima dell'implementazione.
- [ ] Implementare autenticazione prima degli adapter, usare cron server/EuropeRome e processare slot dal più vecchio al corrente. Deduplicare cache in memoria scuola/data per richiesta; non ritentare esiti incerti. Le richieste FCM usano solo progetti/URL previsti dalla configurazione server.
- [ ] Verificare timeout/retry della release Firebase Admin scelta. SendPush deve attendere la conclusione o l'abort effettivo: un semplice Promise.race non annulla I/O. Se l'SDK non espone un limite compatibile col budget, usare nell'adapter l'API ufficiale FCM HTTPv1 con token server a scadenza breve, trasporto OAuth/HTTP con timeout/AbortSignal e JSON wire validato; Firebase Admin resta per Firestore/credenziali. Non modificare classi private vendor. Testare mapping di canale/tag/TTL e distinguere rifiuto esplicito da timeout esito UNKNOWN.
- [ ] Budget massimo25 secondi solo se Vercel lo consente, sempre minore del timeout effettivo host e30 secondi cron-job.org; riservare margine per finish e risposta. Nessun lavoro non atteso dopo la risposta. Un esito FCM dubbio viene persistito UNKNOWN, non “fallito sicuro”.
- [ ] HTTP200 per completato/sospeso, 503 per guasti recuperabili o parziali con contatori; log strutturati senza payload/credenziali. Proteggere anche dryRun e disabilitare invii per default.
- [ ] Documentare configurazione cron POST */10 * * * * con Authorization segreto e allarmi errore/disattivazione, ma non attivarlo qui. .env.example contiene solo nomi già nel design; l'eventuale timeout/deadline aggiuntivo è configurazione tecnica documentata.
- [ ] Run BE test/emulator/lint/build e prova locale con adapter finti; review e commit: feat: dispatch authenticated school push jobs.

## P5 — Coordinatore locale/migrazione/push testabile

**Classificazione/ruolo:** standard, implementer; architettura già fissata.
**Files:** FE notification-state.ts, notification-coordinator.ts e .spec.ts; nessun avvio FCM o cambio UI ancora.
**Interfaces:**
- NotificationMode = 'LOCAL'|'MIGRATING'|'PUSH'.
- NotificationState = {version:1; mode:NotificationMode; promptSeen:boolean; consent:boolean; tokenKey?:string; confirmedTopics:string[]; phase?:'SUBSCRIBING'|'CANCELLING_LOCAL'|'ROLLBACK'; cleanupTopics:string[]}.
- NotificationPreferences = {settings:Settings; canteens:LocalCanteen[]}.
- NotificationPermission = 'prompt'|'granted'|'denied'; l'adapter normalizza gli stati nativi equivalenti.
- NotificationPorts.state.load():Promise<NotificationState|null>, state.save(state:NotificationState):Promise<void>; readPreferences():Promise<NotificationPreferences>; isNative:boolean.
- NotificationPorts.local.refresh(preferences:NotificationPreferences):Promise<void>, cancelPending():Promise<void>, pause():void, resume():void.
- NotificationPorts.push.permissions():Promise<NotificationPermission>, requestPermissions():Promise<NotificationPermission>, getTokenKey():Promise<string>, subscribe(topic:string):Promise<void>, unsubscribe(topic:string):Promise<void>.
- new NotificationCoordinator(ports:NotificationPorts): costruttore senza effetti; start usa readPreferences dopo aver caricato lo stato.
- NotificationCoordinator.start():Promise<void>; deferPush():Promise<void>; activatePush():Promise<void>; reconcile(preferences):Promise<void>; onTokenChanged():Promise<void>.
- stato/errore pubblicabile al wrapper UI senza memorizzare token reali nel backend; tokenKey è un identificatore locale, non un token da inviare altrove.

- [ ] Scrivere test delle transizioni con storage/plugin finti. DefaultLOCAL; defer/chiusura non chiama token/subscribe/cancel e mantiene refresh locale. Modifiche successive alle preferenze devono ancora arrivare al pianificatore locale.
- [ ] Testare activate: permesso valido e consenso, topic confermati, cancel locale, salvataggioPUSH; una fase fallita non deve dichiararePUSH. Dopo un solo subscribe riuscito e un secondo fallito, cleanup prima di riprendere la ripianificazione locale. Salvataggio interrotto in ciascuna fase recuperabile al nuovo start.
- [ ] Assertion concrete, più casi descritti senza test specchio:

~~~ts
expect(state.mode).toBe('LOCAL');
expect(calls).not.toContain('getToken'); // dopo defer
expect(calls.indexOf('cancelLocal')).toBeGreaterThan(calls.indexOf('subscribe:done'));
expect(state.mode).toBe('PUSH'); // soltanto dopo cancel+save riusciti
expect(localRefresh).not.toHaveBeenCalled(); // PUSH offline non torna LOCAL
~~~

- [ ] Run FE npm.cmd test -- --watch=false --browsers=ChromeHeadless: fallimenti sulle nuove funzioni, poi transizioni.
- [ ] Implementare una sola coda seriale e snapshot aggiornati, non un workflow engine. Persistere intent/fasi prima degli effetti e risultati di ogni subscribe/unsubscribe; preservare gli avvisi già pendenti finché non è ora di cancellarli. Nessun consenso implicito dopo crash o modale chiusa.
- [ ] Freeze duranteMIGRATING riguarda nuove pianificazioni; quelle già esistenti continuano fino al completamento. Se rollback dopo cancellazione parziale richiede ricostruzione locale, usare preferenze correnti/cache e il builder U3, non getPending come se contenesse necessariamente tutti i tempi originali. Preparare i dati di ripristino prima della cancellazione; se non disponibili, restare LOCAL senza iniziare il cutover.
- [ ] PUSH confermato non riattiva LOCAL su rete assente/revoca; LOCAL con permessoOS negato resta il sistema scelto ma mostra il limite effettivo. Nessun selettore PUSH→LOCAL aggiunto.
- [ ] Run test/lint/build FE. Review e commit: feat: coordinate voluntary local to push migration.

## P6 — Integrazione FCM, modale e impostazioni

**Classificazione/ruolo:** integrazione, integrator.
**Files:** FE package*.json, capacitor.config.ts, manifest Android; firebase-messaging.service.ts; local-notifications.service.ts estratto dal vecchio notifications.service.ts; notifications.service.ts come wrapper unico; app.component.ts, tabs.page.ts, settings.service.ts, events.service.ts, tab2.page.ts/html e relativi .spec.ts.
**Interfaces:**
- SettingsService.ready: Promise<void> risolta dopo storage.create e caricamento iniziale; init non deve attendere ricorsivamente ready.
- LocalNotificationsService mantiene setNotifications(settings?,events?) e cancelPending da U3, con pause/resume per il coordinatore.
- FirebaseMessagingService implementa le porte P5 usando @capacitor-firebase/messaging8.
- NotificationsService.initialize():Promise<void>, activatePush():Promise<void>, status$:Observable<{mode:NotificationMode; sync:'READY'|'PENDING'|'DENIED'|'ERROR'; message?:string}>.

- [ ] Testare che app initialize aspetti platform/storage e sia idempotente, non dipenda dall'apertura di tab2. EventsService aspetta ready prima di leggere catalogo/storage; nessun deadlock in init.
- [ ] Nel browser testare zero chiamate FCM e zero chiamate al plugin locale nativo, nessuna modale/permesso Android; mantenere consultazione/preferenze e indicare che l'invio notifiche è disponibile nell'app Android. isNative viene fissato dal wrapper, non da dati remoti.
- [ ] Testare modale vista una volta, “Non ora”/backdrop/back→defer e nessuna richiesta push; attivazione successiva dalle impostazioni. Android permesso già granted non apre un secondo dialogo di sistema; denied non genera prompt ad ogni riapertura.
- [ ] Testare set desiderato dopo cambio ora/giorno/scuola/flag globale, rinnovo token, due cambi rapidi e offline. Lista confermata cambia solo dopo successo; interruttore off con unsubscribe fallito mostra aggiornamento in attesa e non “disattivato sicuramente”.
- [ ] Run FE test headless. Atteso fail per wrapper/adattatori non implementati.
- [ ] Estrarre il vecchio pianificatore senza eliminarne la logica o alterare i dati; rimuovere le sue sottoscrizioni autonome quando è il wrapper a coordinare, così da evitare schedule fuori controllo. In LOCAL conservare aggiornamento menu, flag per scuola e notifica finale locale. In PUSH nessuna schedule locale.
- [ ] Collegare initialize da AppComponent dopo platform.ready e SettingsService.ready; rimuovere l'iniezione di bootstrap nel solo TabsPage. Un solo set di listener per ricevuti/token/resume; riconciliare al ritorno in foreground e dopo modifiche.
- [ ] Integrare plugin8 e configurazione Android Firebase corretta per it.bionicco.refezione. Disabilitare auto-inizializzazione token prima del consenso, anche al primo lancio; nessun Web service worker o SDK Firestore nel client. Conservare receiver/permessi/risorse locali.
- [ ] Modale Ionic con testo esatto della spec, pulsanti Attiva le notifiche push / Non ora, focus/accessibilità/backdrop; stato sistema locale/push e pulsante Passa alle push nelle impostazioni. Mantenere selettori ore/minuti/giorno e interruttori correnti.
- [ ] Finché mancano configurazione/progetto test, usare mock nelle spec e mostrare un errore controllato all'attivazione, senza cancellare avvisi. Mai inserire una chiave service-account nell'app; google-services.json non sostituisce le credenziali server.
- [ ] Run FE test/lint/build, cap sync e build Android. Prova del rinvio/diniego con veri menu/cache e nuova ripianificazione. Review e commit: feat: integrate consented push while retaining local mode.

## P7 — Icona, testo e apertura della scuola corretta

**Classificazione/ruolo:** standard, implementer; meccanico separabile solo per la risorsa finale già approvata.
**Files:** FE notifications/notification-presentation.ts/.spec.ts; firebase-messaging.service.ts, canteen-menu.page.ts/html/scss con .spec.ts; services/local-notification-plan.ts/.spec.ts, capacitor.config.ts; Android drawable risorsa icona dedicata/manifest; BE message.ts solo se il contratto del rendering lo richiede, con stesso task proprietario.
**Interfaces:**
- parsePushData(input:unknown):PushData|null: valida version/kind/id/data prima di routing.
- openPush(data:PushData):Promise<void>: attende router/storage pronti e apre canteen-menu con id/menuDate/kind validati.
- presentForeground(data:PushData,title:string,body:string):Promise<void>: avviso Ionic apribile; nessuna schedule locale.

- [ ] Scrivere test per payload invalidi/ignoti, scuola rimossa, app a freddo, data non presente, NO_FUTURE_MENU, due scuole e token FCM non incluso negli URL. Nessuna navigazione fino a readiness.
- [ ] In foreground verificare scuola ancora selezionata e preferenze correnti; avviso apribile soltanto per messaggio valido. Un messaggio già affidato a FCM in background può apparire comunque dopo cambio preferenze: non promettere filtraggio JS.
- [ ] Run FE test e BE test message; atteso fail per parser/rendering/navigazione non implementati.
- [ ] Implementare apertura scuola/data ed evidenziazione; se dati esauriti o data assente, messaggio coerente senza eccezioni. Non ricreare automaticamente una scuola rimossa.
- [ ] Creare/verificare small icon bianca su trasparente di mensa/piatto-posate; mantenere notification.png legacy e bubble.wav. Canale school_menus_v1, accento #0fa3b1, testo nativo compatto/espanso su righe e niente **. Non aggirare le preferenze del canale con nuovi ID casuali.
- [ ] Applicare leggibilità e nuova icona anche agli avvisi locali creati da nuove pianificazioni, mantenendo il riepilogo locale esistente e gli identificatori delle risorse legacy. Testare assenza di Markdown letterale nel nuovo builder locale. Non cancellare/riprogrammare gli avvisi già pendenti solo per cambiarne l'aspetto, né modificare canali silenziati dall'utente.
- [ ] Review visiva con screenshot reali Android7/13+, forma compatta/espansa, lock screen, light/dark e font grande; warning chiaramente diverso dal menu. Se la piattaforma tronca, conservare scuola/data e apertura al testo completo.
- [ ] Run test/lint/build nei repository modificati, cap sync/build Android. Review e commit: feat: present readable school notifications and deep links.

## P8 — Quote gratuite, prove reali e attivazione controllata

**Classificazione/ruolo:** integrazione, integrator; final_reviewer obbligatorio.
**Files:** FE docs/verification/push-capacity.md, push-results.md, docs/operations/push-runbook.md; configurazioni server/client reali soltanto con accesso appropriato, mai valori segreti nei report.
**Interfaces:** produce report finale, SHA FE/BE, matrice ambienti e procedura di sospensione/ripresa. Non confondere implementazione automatizzata e servizio attivo.

- [ ] Prima di servizi reali eseguire test FE/BE, emulator, lint/build e revisione della configurazione predefinita con invii sospesi; confermare che unit test/dryRun non inviano e non alterano cursori reali.
- [ ] Tabella di capacità:2 scuole×144 slot×2 offset=576 combinazioni/giorno; circa2304 letture log con 4 verifiche,576 letture cursori,1152 scritture claim/esito prima di errori/transizioni. Misurare anche retry transazionali/SDK, rearm, warning, cleanup max50/tick, dati/indici ed egress. Nessuna lettura Firestore per dispositivo.
- [ ] Fare una simulazione accelerata locale di 7 giorni con due calendari finti, errore/riprova e cambio ora; contare operazioni reali dell'adapter e conservare cursori mentre si eliminano log. Confrontare con quote Spark verificate al momento (50kread/20kwrite/20kdelete giornalieri,1GiB,10GiB egress/mese) e uso già presente nel progetto. Prima attivazione richiede margine ampio, obiettivo consumo previsto sotto il 25% di ciascuna quota; se fallisce, rivedere accessi/stato senza abilitare billing.
- [ ] Verificare nel progetto scelto piano Spark senza fatturazione/servizi a pagamento e database gratuito disponibile; preferire progetto dedicato. Credenziali minime in Vercel, regole deny-all, separazione test/prod e configurazione Android corrispondente. Nessuna promessa di costi zero per crescita arbitraria; quota esaurita significa errore/sospensione, non upgrade.
- [ ] Con accesso disponibile, preparare ambiente test e due dispositivi/scuole. Provare LOCAL dopo aggiornamento mai aperto e dopo reboot; modale/rinvio/diniego con nuovi menu ancora pianificati; passaggio successivo, token rinnovato, rete assente, app chiusa normalmente e click a freddo. Non usare force-stop come equivalente di app chiusa.
- [ ] Provare fine calendario una volta sola per canale/periodo, 8 giorni senza ripetizione, nuovi menu→ripresa al prossimo orario, secondo esaurimento→nuovo warning, weekend GAP, erroreAPI, concorrenza/redeploy, crash fra FCM e finish→UNKNOWN. Documentare che un nuovo iscritto non riceve retroattivamente un warning già mandato.
- [ ] Misurare durata cold/warm del dispatch con Calendar/Firestore/FCM test e limiti effettivi Vercel. Tutte le operazioni devono concludersi/abortire prima del budget e dei30 secondi cron-job.org; niente Promise.race usato come finto abort. Misurare anche quote FCM/Calendar e carico delle API pubbliche.
- [ ] Preparare configurazione cron reviewabile: singolo POST */10 con header Authorization segreto, nessun now/topic arbitrario, allarmi errore/disattivazione attivi; non esporre il segreto nell'URL o negli screenshot. Non attivare prod prima dei gate e delle istruzioni operative dell'utente.
- [ ] Dispatch final_reviewer con contesto pulito, entrambi i range SHA, design e piano. Correggere rilievi confermati usando il ruolo adatto; rieseguire controlli coinvolti dai cambiamenti.
- [ ] Aggiornare runbook: sospensione PUSH_SENDING_ENABLED, gestione UNKNOWN/quote, rotazione credenziali, lettura errori, ripresa senza reinviare esitiSENT, fallback di codice mediante release correttiva. Non riattivare local automaticamente mentre esistono iscrizioni push. Cron fermo non elimina iscrizioni; calendari continui vanno ricontrollati alla ripresa.
- [ ] Commit dei report verificati e consegna con stati separati: implementato/test automatici, dispositivo, servizi reali, cron configurato, produzione attiva, accettazione. Se manca accesso o un gate è rosso, consegnare ciò che è provato e lasciare l'attivazione aperta.

## Self-review del piano

Copertura verificata in stesura: contratti/fuso/limiti messaggi P1; futuro reale P2; memoria oltre 7 giorni e concorrenza P3; auth/budget/retry P4; consenso/rollback P5; LOCAL mantenuto e UI P6; icona/click/accessibilità P7; quote reali, continuità senza apertura e rilascio P8. Le cinque classi Review Focus hanno casi nei task proprietari; le interfacce qui dichiarate sono condivise esplicitamente fra i task.

Nessuna checkbox eseguita durante la scrittura. Accesso a Firebase/Vercel/signing e dispositivi resta un gate dell'esecuzione, non una decisione di prodotto ancora aperta.

Fonti per l'esecuzione: [FCM API](https://firebase.google.com/docs/cloud-messaging/send/v1-api), [transazioni Firestore](https://firebase.google.com/docs/firestore/manage-data/transactions), [emulator](https://firebase.google.com/docs/firestore/security/test-rules-emulator), [quote](https://firebase.google.com/docs/firestore/quotas), [plugin Messaging](https://capawesome.io/docs/sdks/capacitor/firebase/cloud-messaging/), [Luxon](https://github.com/moment/luxon/blob/master/README.md).
