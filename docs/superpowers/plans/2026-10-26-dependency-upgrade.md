# Aggiornamento conservativo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** aggiornare app Android e backend conservando menu, dati, contratto API e notifiche locali, compresa la consegna dopo aggiornamento senza aprire l'app.

**Architecture:** migrare prima il piccolo backend mantenendo l'API grezza, poi Angular/Ionic e infine Capacitor/Android. L'app aggiornata deve funzionare autonomamente con il sistema locale; il piano push è una consegna successiva.

**Tech Stack:** Angular 21.x, Ionic 8.x, Capacitor 8.x, Android API 24–36; Next 16.x e React compatibile; Node 24 LTS finale; Jasmine/Karma frontend, Vitest backend.

**Spec:** [design approvato](../specs/2026-10-26-dependency-upgrade-design.md), inclusi i vincoli di continuità del [design push approvato](../specs/2026-10-26-push-notifications-design.md).

**Stato:** piano scritto il 26 ottobre 2026, da revisionare prima dell'esecuzione. Nessuna checkbox è completata dalla sola stesura.

## Global Constraints

- Android minimo API 24 (Android 7); compile/target SDK 36.
- Angular 21.x, Ionic Angular 8.x, Capacitor core/android/CLI 8.x con plugin compatibili. Nessuna beta/canary.
- Mantenere URL, applicationId `it.bionicco.refezione`, chiavi di firma e dati utente dell'app esistente.
- Preservare scuole selezionate, nomi, colori, notifiche globali/per scuola, giorno e orario; non cambiare le chiavi `myCanteens` e `settings`.
- App Android in ambito; nessuna promessa di build/accettazione iOS. Non cancellare il progetto iOS né alterare identificatori.
- Nessun cambio framework, riscrittura del backend, introduzione obbligatoria di standalone, signals o zoneless.
- Nessuna attivazione di piani a pagamento. Nessun deploy, pubblicazione Play o invio push richiesto da questo documento.
- Conservare il pianificatore locale completo: chi non passa alle push deve continuare a usarlo anche nella seconda consegna.

## Review Focus

1. Aggiornamento senza primo avvio e riavvio telefono: gli allarmi esistenti devono ancora arrivare — U5/U6.
2. Persistenza Ionic Storage dopo salto Angular/Capacitor: nessuna perdita di scuole, colori o consenso — U3/U6.
3. Plugin locali e permessi allarmi: non confondere permesso notifiche, permesso allarmi e booleani — U3/U5.
4. API Next aggiornata contro vecchi client/offline: annullamenti e ricorrenze non devono cambiare forma — U2/U6.
5. Local date, oggi/domani e invocazioni concorrenti: niente notifiche nel passato o cancellazioni fuori ordine — U3/U6.

## Repository, ruoli e ordine

FE = C:/Projects/bionicco/refezione; BE = C:/Projects/bionicco/refezione-be. I percorsi BE qui sotto sono relativi alla sua radice; i report comuni sono relativi a FE. Non copiare il backend dentro FE per aggirare limiti di scrittura. Attivare accesso autorizzato al repository fratello quando si eseguirà il piano.

Base osservata: FE master 1c05658; BE 3d53f79. Ricontrollare entrambi all'avvio. La modifica preesistente FE .vscode/extensions.json resta esclusa dai commit.

Esecuzione subagent-driven secondo le istruzioni dell'utente: contesto pulito fork_turns=none, specifica e singolo task passati per percorso; mai ereditare tutta la conversazione. Ruoli verificati nei file locali:
- mechanical_worker: gpt-6-luna, medium, solo attività meccaniche isolate.
- implementer: gpt-6-sol, medium, sviluppo e review di task normali.
- integrator: gpt-6-sol, high, migrazioni/coordinamento/debug complesso.
- final_reviewer: gpt-6-sol, high, sola lettura, review complessiva finale.

L'orchestratore mantiene architettura e decisioni. Una difficoltà d'integrazione si scala una volta al ruolo adatto; niente tentativi ripetuti economici. Usare modelli/ruoli effettivamente disponibili al momento dell'esecuzione, senza ereditarietà silenziosa.

Ordine U1→U2→U3→U4→U5→U6. Non installare dipendenze FE da due agenti contemporaneamente. Ogni task termina con test/check pertinenti, review circoscritta e commit dei soli file propri; registrare SHA nei due repository. Nessun push remoto implicito.

## File Structure

| Area | File e responsabilità |
| --- | --- |
| Baseline/accettazione FE | docs/verification/upgrade-baseline.md e upgrade-results.md: comandi, runtime, SHA, esiti e gate |
| Contratto backend | BE src/lib/canteens.ts: catalogo e tipo CanteenConfig; src/lib/calendar-client.ts: fetch grezzo e normalizzazione compatibile; route.ts: HTTP |
| Test backend | BE vitest.config.ts, src/lib/calendar-client.test.ts, src/app/api/refezione/route.test.ts, src/test/fixtures/calendar-events.json |
| Notifiche locali FE | src/app/services/local-notification-plan.ts: costruzione pura degli avvisi; notifications.service.ts: permessi/cancellazione/schedule serializzata |
| Test FE | local-notification-plan.spec.ts, notifications.service.spec.ts, settings.service.spec.ts, events.service.spec.ts nei rispettivi folder |
| Migrazione web | package*.json, angular.json, tsconfig*.json, .eslintrc.json o sostituto supportato, src/main.ts, polyfills.ts; solo sorgenti toccati dalle migrazioni |
| Migrazione Android | capacitor.config.ts, android/variables.gradle, build.gradle, wrapper, app/build.gradle, manifest e file generati da cap sync |
| Bridge condizionale | android/app/src/main/java/it/bionicco/refezione/LegacyNotificationsRestoreReceiver.java e manifest: solo se la verifica U5 ne dimostra la necessità |

## U1 — Baseline riproducibile e matrice runtime

**Classificazione/ruolo:** standard, implementer. Task di verifica/documentazione, senza test artificiali di versioni.
**Files:** creare FE docs/verification/upgrade-baseline.md; aggiornare soltanto promemoria runtime non segreti se necessari.
**Interfaces:** produce SHA iniziali FE/BE, runtime riproducibili, fixture anonime e lista dei gate mancanti; nessuna nuova API applicativa.

- [ ] Rilevare git status/log/worktree in entrambi i repository; identificare modifiche concorrenti e registrare i due SHA. Non fare stash/reset delle modifiche altrui.
- [ ] Verificare Node/npm/Java/SDK/Chrome e disponibilità dei dispositivi; leggere soltanto nomi delle variabili necessarie, mai stampare file di credenziali.
- [ ] Riprodurre FE Angular 16 con Node 18.20.x locale; passaggi Angular 17–19 con Node 18.20.x o 20.19.x compatibile, Angular 20/21 con Node 24.x. Runtime intermedi EOL restano solo strumenti locali temporanei. Prima di ogni passaggio riconfermare la matrice ufficiale.
- [ ] In ciascun repository usare npm.cmd ci sul lockfile originale, senza aggiornamenti automatici. FE: npm.cmd run build -- --configuration production; npm.cmd run lint. BE: npm.cmd run build e npm.cmd run lint con runtime supportato dalla base. Registrare anche eventuali errori preesistenti: la baseline non è una promessa di verde.
- [ ] FE: eseguire npm.cmd test -- --watch=false --browsers=ChromeHeadless; rilevare che attualmente mancano spec funzionali. Non considerare “zero test” una copertura.
- [ ] Preparare due installazioni controllate vecchia/nuova con stessa firma QA e applicationId; se Play App Signing è coinvolto, distinguere la firma di upload dalla firma dell'app distribuita. Non usare disinstallazione o adb force-stop nel percorso “aggiorna senza aprire”.
- [ ] Documentare build/versionCode attuale, persistenza e comportamento osservato dei menu/notifiche su un dispositivo di test, usando dati anonimi. Nessuna modifica a calendari di produzione per creare fixture.
- [ ] Commit del solo report: docs: record reproducible upgrade baseline. Se signing/dispositivo/API reale mancano, indicare gate aperti e continuare i task indipendenti.

## U2 — Backend supportato con contratto vecchi client protetto

**Classificazione/ruolo:** integrazione, integrator.
**Files:** BE package*.json, tsconfig.json, next.config.js, configurazione ESLint, vitest.config.ts, .env.example senza valori reali, README.md; creare src/lib/canteens.ts e calendar-client.ts con relativi test; modificare src/app/api/refezione/route.ts.
**Interfaces:**
- CanteenConfig contiene gli stessi campi pubblici attuali; esportare canteens: readonly CanteenConfig[].
- fetchCalendarRaw(school: CanteenConfig, fromIso: string, options: {bypassCache: boolean}): Promise<CalendarResponse>; CalendarResponse conserva gli attributi grezzi e items normalizzato ad array.
- GET mantiene lista scuole senza id e {data: CalendarResponse} con id. Parametri id/date/cache preservati.
- Errori: 400 per invalidId/invalidDate; 502 calendarUnavailable per upstream/shape non valida; 504 calendarTimeout. I vecchi client ottengono un errore HTTP e attivano il fallback cache esistente.

- [ ] Aggiungere Vitest dev, script test = vitest run e configurazione ambiente node; nessun jsdom/plugin React necessario per test di route e funzioni pure. Scrivere fixture con evento singolo, ricorrenza, annullamento, summary assente e lista vuota.
- [ ] Scrivere prima i test di contratto, con fetch finto e chiave finta. Assertion minime:

~~~ts
expect(await listResponse.json()).toEqual(catalogFixture);
expect(body.data.items[0].recurrence).toEqual(['RRULE:FREQ=WEEKLY;COUNT=3']);
expect(cancelled.start).toEqual({date: null});
expect(cancelled.summary).toBe('Annullato');
expect(upstreamFailure.status).toBe(502);
expect(fetchOptions.next.revalidate).toBe(3600); // cache normale
~~~

  Aggiungere cache bypass=0, timeout, URL encoding, id/data non validi e risposta HTTP200 con errore provider. Una lista Calendar valida senza items significa []; un envelope malformato non diventa un menu vuoto.
- [ ] Run BE npm.cmd test -- src/lib/calendar-client.test.ts src/app/api/refezione/route.test.ts. Atteso: fail sui comportamenti mancanti, non per segreti/rete reale.
- [ ] Estrarre il catalogo senza perdere campi, spostare GOOGLE_CALENDAR_API_KEY in env server, normalizzare gli errori e preservare il formato degli eventi grezzi. Non aggiungere singleEvents all'endpoint pubblico. Timeout fetch massimo 8 secondi; non loggare URL contenenti la chiave.
- [ ] Migrare Next 13→14→15→16 seguendo guide/codemod delle major coinvolte, con build a ogni major. Scegliere patch corrette dentro Next 16 (16.4.3 osservata), React/DOM/tipi e Node 24 compatibili; non passare da canary. Gestire caching di fetch/route e API asincrone soltanto dove usate.
- [ ] Sostituire next lint con eslint . e configurazione Next supportata; verificare lint separatamente dalla build. Aggiornare .env.example/README con soli nomi; per la chiave precedentemente versionata documentare restrizione/rotazione come gate operativo, senza riscrivere la storia Git.
- [ ] Run BE npm.cmd test; npm.cmd run lint; npm.cmd run build; npm.cmd audit --omit=dev. Atteso: contratto invariato e nessun advisory runtime critico/high non valutato. Verificare su un'istanza locale che la pagina informativa rimanga leggibile.
- [ ] Review circoscritta e commit BE: chore: upgrade supported backend preserving calendar API. Registrare SHA nel report FE; nessun deploy automatico.

## U3 — Notifiche locali corrette e aggiornamenti a basso impatto

**Classificazione/ruolo:** standard, implementer; scalare a integrator se emergono interazioni native.
**Files:** FE src/app/services/local-notification-plan.ts e .spec.ts; notifications.service.ts e .spec.ts; settings.service.spec.ts; events.service.spec.ts; package*.json.
**Interfaces:**
- buildLocalNotificationPlan(settings: Settings, events: CalendarEventGroup[], now: Date): LocalNotificationSchema[]: pura, non muta eventi/preferenze.
- NotificationsService.setNotifications(settings?, events?): Promise<void>: mantiene chiamanti attuali, serializza aggiornamenti.
- NotificationsService.cancelPending(): Promise<void>: attende getPending e cancel; utilizzabile nel futuro passaggio push.

- [ ] Scrivere spec significativi con plugin/storage/HTTP finti. Data-menu 27/10/2026, offset1 e 12:10 devono produrre 26/10/2026 12:10:00.000 locali; offset0 produce il 27. Non modificare l'oggetto Date d'origine, saltare orari già trascorsi e scuole con flag false.
- [ ] Testare la notifica finale il giorno successivo all'ultimo menu, applicando anche l'offset, senza una notifica finale per lista realmente vuota. Testare impostazioni globali false, display denied/granted e due cambi rapidi:

~~~ts
expect(plan[0].schedule?.at).toEqual(new Date(2026, 9, 26, 12, 10, 0, 0));
expect(originalMenuDate.getDate()).toBe(27);
expect(scheduleSpy).not.toHaveBeenCalled(); // display denied
expect(callOrder).toEqual(['getPending', 'cancel:done', 'schedule']);
~~~

- [ ] Run FE npm.cmd test -- --watch=false --browsers=ChromeHeadless. Atteso: almeno i nuovi casi giorno/permessi/ordine falliscono prima della correzione. Assicurarsi che Karma scopra ed esegua realmente le spec.
- [ ] Estrarre solo il builder puro; usare il risultato di addDays, azzerare secondi/millisecondi, controllare permission.display e attendere cancellazioni/schedule. Sostituire toPromise con lastValueFrom nel servizio toccato, mantenendo RxJS7. Evitare race applicando snapshot immutabili delle impostazioni e l'ultimo stato richiesto.
- [ ] Testare Ionic Storage con copie persistenti: scuole/colori/nomi/flags/orario invariati; EventsService usa cache valida su HTTP502. Non scrivere test che affermano soltanto la versione della libreria.
- [ ] Aggiornare in commit separabile Ionic alla patch/minor8 corrente (8.8.19 osservata), RxJS7.8.2 e tslib2.x corrente; patch Angular16 soltanto se utile al percorso. Niente major9 Ionic, date-fns4 o Ionicons8. Non aggiornare i plugin Capacitor5 isolatamente come destinazione finale.
- [ ] Run FE test headless, lint e build production. Verificare visivamente select/toggle e la consultazione menu nel browser. Review e commit: fix: preserve local notification scheduling during upgrades.

## U4 — Angular major per major fino a 21

**Classificazione/ruolo:** integrazione, integrator.
**Files:** FE package*.json, angular.json, tsconfig*.json, lint config, src/main.ts, polyfills.ts, app.module.ts e soli componenti/template modificati dalle migrazioni.
**Interfaces:** nessun nuovo contratto prodotto; tutte le interfacce U3 e gli oggetti persistiti restano validi.

- [ ] Eseguire i test U3 come sentinelle prima della migrazione. Non scrivere test di sola configurazione per simulare una verifica che richiede la build.
- [ ] Per ciascuna major 17,18,19,20,21, usare Node compatibile e ng update core/cli della sola major successiva. Prima di applicare, verificare changelog e peer dependency di toolkit, Angular ESLint, TypeScript e Zone. Non usare --force per ignorare incompatibilità.

  Comandi FE, uno per checkpoint: npx.cmd ng update @angular/core@17 @angular/cli@17; poi lo stesso comando con @18, @19, @20 e @21. Eseguire separatamente, non concatenarli in una singola shell. Aggiornare i peer della major prima del controllo del checkpoint.
- [ ] Dopo ogni major rieseguire npm.cmd test -- --watch=false --browsers=ChromeHeadless, npm.cmd run lint e npm.cmd run build -- --configuration production; correggere errori introdotti e creare un commit per checkpoint. Una major rossa non è base per continuare la successiva.
- [ ] Preservare NgModule e Zone: rendere esplicito standalone:false dove le migrazioni lo richiedono, adeguare bootstrap/change detection mantenendo il comportamento precedente. Non introdurre signals, zoneless, nuovo router o ristrutturazioni facoltative.
- [ ] Gestire deprecazioni reali dei pacchetti Angular senza mescolare automaticamente versioni16/20/21; se un pacchetto ormai inutilizzato non ha una release coerente, verificarne tutti gli import prima di rimuoverlo. Non sostituire date-fns/ngx-date-fns per il solo dato anagrafico.
- [ ] Nel checkpoint finale Node 24 + Angular 21, TypeScript >=5.9 <6, RxJS7; allineare @types/node e toolkit. Documentare patch esatte/peer e aggiornare il promemoria Node finale.
- [ ] Verifica browser: elenco scuole, oggi/domani/locale italiano, card passate/future, aggiunta/rimozione, colori/nomi, impostazioni e offline. Controllare resa e compilazione SCSS senza aumentare i budget per nascondere regressioni.
- [ ] Review del salto completo e commit del checkpoint Angular 21; riportare risultati e differenze inevitabili, con controllo di manutenzione entro giugno2027.

## U5 — Capacitor 8, API36 e continuità nativa senza primo avvio

**Classificazione/ruolo:** integrazione, integrator.
**Files:** FE package*.json, capacitor.config.ts; android/variables.gradle, build.gradle, gradle/wrapper/gradle-wrapper.properties, app/build.gradle, AndroidManifest.xml; file generati cap sync. Bridge Java/manifest solo se necessario.
**Interfaces:** stessi applicationId, nome componenti legacy e storage nativo; nessun FCM in questa consegna.

- [ ] Confrontare il sorgente nativo esatto del plugin locale5.0.6 e della versione8 selezionata: receiver TimedNotificationPublisher, storage NOTIFICATION_STORE, chiavi/id/JSON, PendingIntent, restore su boot e package replacement. Conservare nomi e risorse; non basare la compatibilità sulla sola README.
- [ ] Preparare la prova che deve fallire se la continuità è rotta: sulla vecchia build QA firmata programmare un allarme vicino e uno futuro; aggiornare con adb install -r alla candidata stessa firma/applicationId e non aprirla, non force-stop. Attendere l'allarme; ripetere riavviando il telefono prima dell'apertura. Registrare esito attuale, non presumerlo.
- [ ] Migrare Capacitor5→6→7→8 e tutti i plugin alla major corrispondente a ogni passaggio; mantenere local-notifications, Keyboard/Haptics/Status Bar finché necessari. In particolare il plugin locale5 non deve convivere col core8 finale.
- [ ] Aggiornare manifest/config/Java/AndroidX/SDK secondo guide. Target/min finali36/24; AGP8.13.0 e Gradle8.14.3 candidati dalla guida8, JDK richiesto da verificare. Rimuovere opzioni obsolete come bundledWebRuntime soltanto quando richiesto. Non rigenerare android con cap add e non riscrivere manualmente i file generati a ogni sync.
- [ ] Run FE npm.cmd run build -- --configuration production; npx.cmd cap sync android. Da FE/android: .\gradlew.bat :app:assembleDebug e .\gradlew.bat :app:bundleRelease. Atteso: build senza classi/plugin persi; se manca signing, dichiarare che bundle firmato e prova reale restano aperti.
- [ ] Ripetere la prova senza primo avvio sul risultato finale, API24 e Android recente. Se il restore dell'OS/plugin non basta, aggiungere il minimo receiver compatibile per MY_PACKAGE_REPLACED/boot che ripristini gli stessi allarmi dal vecchio storage, senza modificare classi vendor o creare doppi restore. Aggiungere test Android del decode di payload legacy e del riavvio/duplicato broadcast; chiamare il manager del plugin tramite API effettivamente presente, verificata nel pacchetto scelto.
- [ ] Provare permessi notifiche/allarmi concessi e revocati, distinguendo cancellazione OS da bug. Conservare SCHEDULE_EXACT_ALARM e gli asset notification/bubble; nessun permesso USE_EXACT_ALARM aggiunto per aggirare un diniego.
- [ ] Verificare safe area, status bar/tastiera, navigazione back, Browser e layout su API36; nessuna garanzia iOS senza relativa prova. Review e commit: chore: migrate capacitor and retain legacy alarm delivery.

## U6 — Accettazione integrata e consegna

**Classificazione/ruolo:** integrazione, integrator; review complessiva obbligatoria final_reviewer.
**Files:** FE docs/verification/upgrade-results.md; eventuali fix strettamente attribuiti ai task proprietari, con nuovi test solo se correggono logica.
**Interfaces:** produce SHA finali FE/BE e stato dei gate, prerequisito del piano push.

- [ ] Eseguire una volta i controlli finali dopo l'ultimo cambiamento: FE test headless/lint/build production, cap sync e build Android; BE test/lint/build. Registrare comandi, runtime, numeri test ed esiti, senza trasformare un gate non disponibile in successo.
- [ ] Eseguire npm.cmd audit --json e --omit=dev nei due repository; distinguere runtime/toolchain/advisory applicabili. Controllare anche dipendenze Gradle/manifest; npm audit non le copre.
- [ ] Prova in-place e persistenza: scuole multiple, colori/nomi, notifiche10min oggi/domani, versione appena aggiornata mai aperta, riavvio, permessi e offline. Eseguire il vecchio client contro il backend aggiornato su ambiente controllato; nessuna modifica a dati di produzione.
- [ ] Completare la matrice: automatico / browser / emulatore / dispositivo fisico / Calendar reale / compatibilità vecchia app / rilascio. Indicare separatamente i gate reali mancanti. Conservare prove e procedura di riproduzione.
- [ ] Dispatch final_reviewer con contesto pulito, i due range SHA e specifica/piano per percorso. Correggere rilievi confermati col ruolo meno costoso adeguato e rieseguire soltanto i controlli interessati dai nuovi cambiamenti.
- [ ] Commit dei soli report/fix verificati, elenco SHA dei due repository e procedura di ritorno alla release precedente compatibile con gli stessi dati. Nessun reset/disinstallazione come rollback.
- [ ] Consegnare U6 come completato solo con gate obbligatori provati; altrimenti “codice verificato automaticamente, accettazione aperta” con elenco preciso. Aggiornamento librerie e pubblicazione restano stati distinti.

## Self-review del piano

Copertura verificata in stesura: matrice versioni U1/U4/U5; API/credenziali/cache U2; locale/dati/date U3; compatibilità senza apertura U5/U6; accettazione/review/rollback U6. Nessuna fase dipende dalle push. Le interfacce Calendar e pianificatore qui definite sono quelle consumate dal piano successivo.

Questa self-review è documentale; non costituisce esecuzione dei test o prova su dispositivo. Prima di eseguire rileggere entrambi i design approvati e questo piano.

Fonti per l'esecuzione: [Angular](https://angular.dev/reference/versions), [Next 16](https://nextjs.org/docs/app/guides/upgrading/version-16), [Vitest/Next](https://nextjs.org/docs/app/guides/testing/vitest), [Capacitor 8](https://capacitorjs.com/docs/updating/8-0).
