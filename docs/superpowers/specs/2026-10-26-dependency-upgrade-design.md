# Design: aggiornamento conservativo di Refezione

Data: 26 ottobre 2026. Stato: design approvato dall'utente nella conversazione del 26 ottobre 2026. Approvazione alla scrittura del piano esecutivo; implementazione e rilascio non iniziati.

## Obiettivo e motivazione

Portare l'app Android e il backend a una base mantenibile e corretta per gli advisory noti, preservando dati locali, consultazione menu e contratto API. Preparare Capacitor per le push con una consegna di aggiornamento funzionante anche prima del successivo progetto notifiche.

Riferimenti: [analisi e classificazione dipendenze](../../analysis/2026-10-26-upgrades-and-push.md), [snapshot verificato](../../analysis/dependency-snapshot.json), [design push](./2026-10-26-push-notifications-design.md).

## Approcci e scelta

- Percorso conservativo: Angular 21, ultima release Ionic 8, Capacitor 8. Migrazioni necessarie senza introdurre nuove convenzioni applicative.
- Percorso più ampio: Angular 22 e Ionic 9 insieme a Capacitor 8. Supporto più lungo, ma ulteriori cambiamenti Angular/UI/import.

L'utente ha scelto il percorso conservativo e accettato Android 7 come minimo. Angular 21 ha supporto fino a giugno 2027 nella tabella consultata: annotare una verifica di manutenzione prima di quella data.

## Vincoli concordati

- Android minimo API 24 (Android 7); compile/target SDK 36.
- Angular 21.x, Ionic Angular 8.x, Capacitor core/android/CLI 8.x con plugin compatibili. Nessuna beta/canary.
- Mantenere URL, applicationId `it.bionicco.refezione`, chiavi di firma e dati utente dell'app esistente.
- Preservare scuole selezionate, nomi, colori, notifiche globali/per scuola, giorno e orario; non cambiare le chiavi `myCanteens` e `settings`.
- App Android in ambito; nessuna promessa di build/accettazione iOS. Non cancellare il progetto iOS né alterare identificatori.
- Nessun cambio framework, riscrittura del backend, introduzione obbligatoria di standalone, signals o zoneless.
- Nessuna attivazione di piani a pagamento. Nessun deploy, pubblicazione Play o invio push richiesto da questo documento.

## Decisioni tecniche proposte dal progettista

### Versioni e percorso di migrazione

Versioni osservate: Angular core 21.2.25, Ionic 8.8.19, Capacitor core 8.5.3, Next 16.4.3. Sono candidati della ricognizione, non una matrice già provata. Bloccare nel lockfile le ultime patch stabili delle famiglie scelte dopo verifica peer dependency, guide, advisory e build. Non applicare indiscriminatamente `npm audit fix --force`.

Angular va migrato 16→17→18→19→20→21 usando le rispettive migrazioni. Tutti i pacchetti Angular attivi devono essere coerenti; TypeScript, Zone, angular-eslint, typescript-eslint, ESLint e toolkit vanno scelti secondo la versione Angular corrente nel percorso. Preservare il rilevamento cambiamenti basato su Zone e la struttura NgModule: applicare gli adattamenti necessari al bootstrap e ai decorator, senza trasformare tutto il codice per convenzione.

Capacitor va migrato 5→6→7→8 seguendo le guide native, senza rigenerare da zero Android. Allineare manifest, Gradle, AGP, Java, SDK, AndroidX e plugin alle guide della destinazione. La coppia attuale AGP 8.10/Gradle 8.11.1 è compatibile: non è un errore da correggere isolatamente. La guida Capacitor 8 indica AGP 8.13.0 e Gradle 8.14.3; verificare i requisiti JDK prima dell'esecuzione. Correggere configurazioni rimosse, come eventuali opzioni Capacitor obsolete, nei soli punti necessari.

Runtime finale proposto: Node 24 LTS, patch supportata (24.18.0 presente sulla macchina). Riprodurre la base Angular 16 con Node 18 compatibile solo in ambiente locale, poi usare runtime intermedi previsti dalla matrice Angular; non tentare la vecchia build direttamente su Node 24 e non distribuire Node EOL in produzione.

### Dipendenze che possono restare

Ionic Storage Angular 4 e rrule 2.8.1 restano. Conservare date-fns 2.30/ngx-date-fns 10 e Ionicons 7 finché la build della destinazione ne dimostra la compatibilità. Se una di queste impedisce l'aggiornamento, provare prima un allineamento supportato della stessa libreria, con verifica di locale/date/template; una sostituzione estesa richiede riaprire il perimetro.

Nessuna rimozione preventiva dei plugin Keyboard, Haptics e Status Bar basata sul solo mancato import TypeScript. Gli aggiornamenti di patch/minor senza modifiche attese restano separati dai salti major per diagnosticare regressioni.

### Le notifiche locali devono funzionare alla fine di questo progetto

Questo piano deve produrre un'app utilizzabile senza dipendere dal rilascio delle push. Di conseguenza `@capacitor/local-notifications` va portato alla major compatibile con Capacitor 8: non si può lasciare il plugin 5 dentro una base 8. La successiva migrazione push deve conservare il sistema locale per chi aggiorna senza aprire l'app, fino al consenso esplicito al passaggio.

Il mantenimento non è limitato alla consegna intermedia o agli avvisi già programmati: nella fase push gli utenti che rimandano o non autorizzano continuano con l'intero pianificatore locale, aggiornato da menu/impostazioni/scuole. Non rimuoverne funzionalità dando per scontata un'adesione automatica al nuovo sistema.

Continuità senza primo avvio come gate: confrontare receiver, PendingIntent, preferenze native e manifest del plugin locale 5.0.6 e della precisa release 8 scelta. Preservare componenti, chiavi di storage e risorse come `notification`/`bubble`; non cancellare avvisi o dati in hook di aggiornamento. Valutare l'eventuale bridge nativo per package-replaced/boot solo se necessario, senza assumere che il plugin ripristini gli allarmi durante l'aggiornamento.

Nel servizio attuale sono visibili il risultato di `addDays` ignorato, il controllo permessi trattato come booleano e cancellazioni non attese. Verificare i comportamenti con test mirati; correggere quanto necessario a garantire “menu oggi” / “menu domani ricevuto oggi”, permessi e assenza di pianificazioni concorrenti nella consegna aggiornata. Queste correzioni sono incluse soltanto per mantenere funzionante la versione intermedia; non aggiungere altre funzioni alle notifiche locali.

Verificare e documentare il comportamento Android degli allarmi esatti secondo le API usate dal plugin. La fase push eliminerà la dipendenza funzionale dagli allarmi solo per gli utenti che hanno concluso il passaggio: conservare permessi/receiver per gli altri. Un permesso revocato dal sistema può impedire la continuità e va distinto da una regressione della migrazione.

### Backend

Destinazione proposta: Next 16.x stabile corretto per gli advisory correnti, con React/React DOM e tipi compatibili; runtime Node supportato comune all'ambiente finale. Escludere Next 14 come destinazione finale fuori supporto.

Preservare `GET /api/refezione`: senza id continua a restituire la lista scuole; con id valido continua a restituire `{data: ...}` e gli eventi grezzi attesi dai vecchi client, compresi ricorrenze ed eventi annullati. Conservare parametri id/date/cache e comportamento utile della cache; non cambiare l'API pubblica in una lista di menu espansi.

Estrarre la configurazione scuole in un modulo server riusabile mantenendo tutti i metadati. Spostare la chiave Calendar in configurazione server, verificarne restrizioni/esposizione senza riportarla in log o documenti. Gestire timeout, status HTTP e risposte senza items; il failure path non deve generare un'eccezione incontrollata o restituire dati di errore come menu. Definire status HTTP/JSON degli errori compatibili con il fallback cache dell'app.

Next, lint e caching hanno cambiamenti fra major: migrare la configurazione e il comando `next lint` a uno strumento effettivamente supportato. Proteggere il contratto con fixture prima del salto. Non introdurre Firebase o cron in questo progetto: appartengono al secondo.

## Confini e consegne

Tre blocchi verificabili, coordinati da un solo futuro piano di aggiornamento:
1. Backend corretto e compatibile con vecchie app.
2. Migrazione web Angular/Ionic con dati e UX preservati.
3. Migrazione Android/Capacitor e consegna completa con notifiche locali ancora operative.

I blocchi possono avere commit separati nei due repository; registrare entrambi gli SHA. Preservare modifiche concorrenti, inclusa la modifica preesistente a `.vscode/extensions.json`. I documenti comuni restano in `refezione/docs`; eventuali modifiche al repository fratello richiederanno il corretto accesso in esecuzione, non copie del backend dentro l'app.

## Accettazione

- Build web production, lint e test mirati sulle logiche toccate; nessun test che si limiti a confrontare versioni hardcoded.
- API verificata tramite fixture e ambiente di test: scuole, menu, annullamenti, ricorrenze, cache ed errore sorgente; vecchio client ancora compatibile.
- Build Android release e debug, manifest risultante e dipendenze native controllati; audit npm finale con classificazione degli eventuali residui.
- Aggiornamento in-place dalla release attuale: dati e preferenze intatti, nessuna disinstallazione per far passare la prova.
- Aggiornamento in-place con avvisi già programmati: non aprire l'app dopo l'installazione, attendere la consegna e ripetere con riavvio del telefono prima del primo avvio. Questa prova richiede APK firmati compatibili; se non eseguibile resta un gate aperto, non si presume superata dalla sola build.
- Verifica Android 7/API 24 e Android recente con permessi runtime; consultazione menu, offline/cache, scuola aggiunta/rimossa, colori/nomi, link Browser, tastiera, back, safe area e notifiche locali oggi/domani.
- Evidenze separate per comandi automatici, emulatore, dispositivo fisico, API reali e accettazione. Un gate non provato resta aperto.
- Revisione finale dell'intera modifica con `final_reviewer`; nessuna pubblicazione automatica.

## Scelte lasciate all'implementatore e prerequisiti

L'implementatore sceglie patch compatibili, piccoli adattamenti alle migrazioni e organizzazione minima dei test, usando gli strumenti già presenti. Non può cambiare famiglie/versioni obiettivo, minimo Android, dati o contratto prodotto per risolvere un errore di build.

Prima di modificare, acquisire stato Git e baseline riproducibile; se signing/SDK/ambiente non sono disponibili, completare i controlli possibili e indicare il gate, senza inventare evidenze. Accesso a Play Console e distribuzione restano attività esplicite successive.

## Fonti verificate

- [Matrice Angular](https://angular.dev/reference/versions) e [supporto](https://angular.dev/reference/releases).
- [Capacitor 8](https://capacitorjs.com/docs/updating/8-0).
- [Supporto Next](https://nextjs.org/support-policy).
- [Requisiti Play](https://support.google.com/googleplay/android-developer/answer/11926878).
