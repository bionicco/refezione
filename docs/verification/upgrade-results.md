# Risultati della verifica dell’aggiornamento

Stato della consegna aggiornato al **30 ottobre 2026**. Test, audit e prove sull’emulatore riportati qui sono stati eseguiti il **28 ottobre 2026** sullo stesso contenuto poi committato. Non rappresentano nuovi controlli eseguiti il 30 ottobre.

**Codice verificato; accettazione del rilascio ancora aperta.** I commit sono locali sui branch `chore/dependency-upgrade`. Non sono stati eseguiti push, merge sui branch pubblicati, deploy o scritture su Google Calendar.

## Commit consegnati

| Repository | Commit finale del codice | Contenuto |
| --- | --- | --- |
| Frontend `refezione` | `24572b0b4da9f8ff10874d50b1552f51a8a2a3ec` | Capacitor 8, Android API 36/minimo 24, correzione della cancellazione vuota e selezione del plugin notifiche compatibile con il recupero al riavvio. |
| Backend `refezione-be` | `2e95efdc35fa0855da255c0f9a9819e1a3b022ab` | Vitest 4.1.12 e patch compatibili delle dipendenze di sviluppo vulnerabili. |

Il backend applicativo Next/API era stato aggiornato nel commit `0fb7309a97f1a5ea11d70f9a47d631fbd9776748`. Il checkpoint Angular 21 è `b938710dec6bf75143848a8c2725249165a1d283`; la correzione delle occorrenze ricorrenti è `e6b8713173f6ea811126ca7e7f81d3e99a594d47`.

I riferimenti pubblicati sono rimasti invariati: frontend `master` a `6807b6635d07a3923e3eb1309af9ad394e2efa64`, backend `main` a `3d53f794d0b0e02d5402362fdd061b49eebe769a`. Ogni commit del codice è stato preceduto dalla conferma esplicita dell’utente. Questo report è un artefatto U6 separato e richiede la propria conferma prima del commit.

## Versioni e migrazioni

| Area | Versioni verificate |
| --- | --- |
| Frontend | Angular 21.2.25, CLI/DevKit 21.2.28, TypeScript 5.9.3, Ionic Angular 8.8.19, RxJS 7.8.2, Zone 0.15.1. |
| Capacitor | Core/Android/iOS/CLI 8.5.3; App 8.1.2, Browser 8.0.5, Haptics 8.0.2, Keyboard 8.0.6, Local Notifications **8.2.1**, Status Bar 8.0.4. |
| Android | Minimo API 24, compile/target API 36, JDK 21, AGP 8.13.0, Gradle 8.14.3. |
| Backend | Next 16.4.3, React/DOM 19.3.1, ESLint 9.39.5, Vitest 4.1.12. |
| Ambiente dei controlli | Node 24.18.0, npm 11.16.0; Node 18.20.8 usato soltanto nei passaggi Angular intermedi compatibili. |

Angular è stato migrato separatamente attraverso 17, 18, 19, 20 e 21, con test/lint/build a ogni checkpoint. Capacitor è passato attraverso 6.2.2 e 7.6.9 prima della versione 8, con build web, sync Android e APK intermedi riusciti. Next 14, 15 e 16 hanno superato le rispettive build prima del commit backend.

Sono conservati NgModule e Zone, `applicationId`/namespace `it.bionicco.refezione`, versionCode 7/versionName 1.2.1, chiavi persistenti `myCanteens` e `settings`, origine Android `https://localhost` già esplicita nella versione precedente e risorse `notification`/`bubble`. Non è stata introdotta una migrazione FCM.

## Comportamenti corretti e contratti preservati

- Le modifiche a una singola occorrenza ricorrente sostituiscono soltanto la relativa posizione della serie. Il confronto usa calendario, ID della serie e data originale; spostamenti e cancellazioni non nascondono eventi estranei. Il raggruppamento usa giorni locali anche nel cambio di ora di ottobre.
- Il piano notifiche applica offset e orario senza modificare le date dei menu, evita gli avvisi già trascorsi o disabilitati e conserva l’avviso finale dopo l’ultimo menu disponibile. Gli aggiornamenti serializzano cancellazione e programmazione, verificano il permesso di visualizzazione e impediscono alle richieste lente precedenti di sostituire quelle nuove.
- Una lista menu vuota non genera `EmptyError`. La cancellazione nativa viene saltata soltanto quando non ci sono notifiche pendenti; la nuova regressione copre cancellazione pubblica e successiva programmazione.
- Il backend conserva catalogo, campi grezzi degli eventi e formato `{data: CalendarResponse}`. Errori di input, upstream e timeout sono distinti; cache normale di un’ora e bypass restano verificati. Le risposte upstream malformate non diventano menu vuoti. La chiave Calendar è letta dall’ambiente server.

## Recupero al riavvio: scelta e prova reale

L’utente ha richiesto di recuperare le notifiche scadute mentre il telefono era spento, come nella versione precedente.

Il primo candidato Local Notifications 8.3.1 conservava i record consegnati e saltava le one-shot con orario trascorso al boot, senza distinguere una consegna reale da un allarme mancato. La selezione finale è quindi il pin esatto dell’[ufficiale 8.2.1](https://registry.npmjs.org/@capacitor/local-notifications/-/local-notifications-8.2.1.tgz), precedente alla [riscrittura 8.3](https://github.com/ionic-team/capacitor-local-notifications/commit/2bcb3757546d00fe2ccd1bf0f61a060eeb842880).

Il confronto degli archivi esatti conferma il recupero a circa 15 secondi dal ripristino e la cancellazione del record dopo la consegna. Storage, modello e serializzazione del piano in 8.2.1 coincidono con 5.0.6; identità dei receiver e PendingIntent restano compatibili. Tutti i 37 file installati del pacchetto corrispondono all’archivio ufficiale verificato. Non sono stati aggiunti receiver applicativi, patch vendor o migrazioni distruttive.

Il pin è un’eccezione di compatibilità documentata: non implica una garanzia di manutenzione indipendente della minor 8.2. Prima di aggiornare nuovamente il plugin occorre riprovare recupero e assenza di duplicati.

Prova sul dispositivo QA indicato dall’utente, `Medium_Phone_API_37.0`, Android API 37, il 28 ottobre, tempi CET:

| Passaggio | Osservazione |
| --- | --- |
| Preparazione | Menu reale delle due mense, allarme ID16 previsto alle 16:20; nome/colore personalizzati e permessi conservati. |
| Spegnimento | Android spento alle 16:10:01 e rimasto spento oltre la scadenza, senza modificare l’orologio o il payload. |
| Primo avvio a freddo | Avvio alle 16:20:42.965 senza snapshot; nessuna apertura dell’app. |
| Recupero | Receiver avviato dal sistema alle 16:21:50.477; notifica con entrambi i menu creata alle 16:22:06.681. Screenshot e record Android concordano. |
| Stato dopo la consegna | ID16 eliminato dallo storage; ID futuri 17/18/20 conservati. |
| Secondo avvio a freddo | Dopo un altro spegnimento, BOOT_COMPLETED terminato alle 16:24:44.979. Alle 16:25:56, oltre 72 secondi dopo, nessuna notifica o record ID16; allarme futuro ID17 ancora registrato esattamente. |
| Riapertura normale | Solo dopo le due verifiche è stata aperta l’app: scuole, nome, colore, orario e preferenze conservati. |

Non sono stati usati force-stop, disinstallazione, azzeramento dei dati o APK precedenti simulati. Questa prova dimostra il recupero e la non ripetizione sul candidato/API 37; non sostituisce l’aggiornamento dalla vera versione pubblicata con la stessa firma.

## Verifiche automatiche e audit del 28 ottobre

| Controllo | Esito |
| --- | --- |
| FE ChromeHeadless | **20/20** test superati. |
| FE lint, build produzione, peer tree | Superati; bundle iniziale 805.79 kB, budget invariati. |
| Sync Android | Superato, sei plugin della major 8; Local Notifications 8.2.1. |
| APK debug e bundle release | `assembleDebug` e `bundleRelease` superati sul candidato finale; firma debug verificata e invariata. Il bundle release è **non firmato**. |
| BE test | **24/24** test fake-fetch del contratto API superati. |
| BE lint, build, peer tree | Superati. |
| FE npm audit runtime | **0** voci vulnerabili. |
| FE npm audit completo | **9** voci di pacchetti nel tooling: 1 high e 8 moderate, dopo patch compatibili che hanno ridotto le precedenti 22. |
| BE npm audit completo e runtime | **0** voci in entrambi, dopo la correzione delle precedenti 7 nel tooling. |
| Dipendenze native | Query OSV su **51** coordinate Maven risolte: nessun ID restituito. Due coordinate dirette AGP/google-services verificate separatamente, anch’esse senza ID. |
| Review indipendente | Interi branch FE/BE e candidato finale approvati per un checkpoint locale, con accettazione del rilascio aperta. Il problema del recupero al boot è chiuso dalla selezione 8.2.1 e dalla prova reale. |

Le voci FE residue riguardano i pin degli strumenti Angular/dev-server e il grafo xcode/uuid della CLI Capacitor; non sono incluse nel grafo runtime npm. Non sono stati usati Angular 22, override forzati o downgrade della CLI per nasconderle. I risultati OSV sono limitati alla copertura della banca dati e alle coordinate interrogate: non coprono esaustivamente i transitivi dei plugin di build o il comportamento nativo.

Restano diagnostiche note: warning Angular NG8107 e CommonJS localforage, configurazione Vitest compatibile oggi ma segnalata per un futuro loader Vite, e un errore intercettato di iniezione CSS safe-area al primo avvio dell’Activity dopo il boot. Per quest’ultimo è stato verificato il successivo tentativo `onPageCommitVisible`: header, tab e area gesti risultavano leggibili, senza crash o regressione visiva osservata. Nessuna soppressione dei log o patch vendor è stata introdotta.

## Accettazione ancora aperta

- Prove su **API 24 e API 36**: API 37 è evidenza aggiuntiva, non sostitutiva.
- Aggiornamento dalla vera APK pubblicata basata su Capacitor 5, con identità/firma compatibili, senza prima apertura e dopo riavvio. L’utente non dispone dell’APK precedente e della firma QA.
- Consegna effettiva degli allarmi futuri successivi, cancellazione prima del boot, matrice completa di revoca dei permessi e riproduzione udibile del suono. Il canale nativo risolve a `bubble.wav`; l’emulatore era avviato senza audio.
- Verifica completa offline, browser desktop e plugin Browser esterno. La verifica visiva desktop era stata rifiutata dall’ambiente; il sottoinsieme nativo descritto sopra è stato osservato.
- Backend aggiornato contro Calendar reale e client pubblicato precedente. I test coprono il contratto con fetch finto; la nuova app ha letto il servizio già pubblicato, non un deploy del nuovo backend.
- Provisioning, restrizione e rotazione/revoca della chiave Calendar precedentemente versionata, a cura del proprietario del progetto Google Cloud.
- Firma e numerazione di rilascio, pubblicazione e accettazione in produzione. VersionCode 7 è rimasto invariato perché questo lavoro non è un rilascio.
- Sync, build e prove iOS: i pacchetti sono allineati, ma non è stata dichiarata accettazione iOS.

## Riproduzione, ritorno alla versione precedente e manutenzione

Per completare l’accettazione, usare un dispositivo QA e APK vecchia/nuova con lo stesso applicationId e certificato, con numerazione appropriata: programmare allarmi vicini e futuri nella vecchia app, aggiornare con `install -r`, non aprire né forzare l’arresto dell’app e osservare la consegna. Ripetere riavviando prima dell’apertura, poi su API 24 e 36; registrare separatamente permessi e cancellazioni operate dal sistema.

Il ritorno a una release precedente deve conservare i dati: niente disinstallazione o reset. Android richiede un artefatto con la stessa firma e versionCode accettabile, eventualmente ricostruito dal sorgente precedente con un codice maggiore. Il backend richiede un artefatto compatibile e configurazione della chiave aggiornata. Ogni promozione o rollback resta soggetto a un’autorizzazione di rilascio separata.

Riesaminare la manutenzione Angular 21 entro maggio 2027, prima della fine LTS approssimativa di giugno 2027 verificata durante il lavoro. Il pin notifiche 8.2.1 richiede rivalutazione di compatibilità e sicurezza prima di ogni futuro aggiornamento.

## Evidenze di dettaglio

Piano e design: `docs/superpowers/plans/2026-10-26-dependency-upgrade.md` e `docs/superpowers/specs/2026-10-26-dependency-upgrade-design.md`.

Log e report locali nella directory ignorata `.superpowers/sdd/2026-10-26-dependency-upgrade/`:

- `task-2-report.md`, `task-3-report.md`, report Angular `task-4-ng17` fino a `task-4-ng21` e `recurring-exception-fix/report.md` per i checkpoint iniziali.
- `task-6-backend-fix-report.md` e log/JSON `u6-be-fix-*` per il candidato backend poi committato.
- `task-7-native-recovery-investigation.md` e `task-7-native-recovery-implementation.md` per selezione esatta, integrità e build finali.
- `task-7-native-recovery-qa.md`, screenshot e record `task-7-qa-*` per recupero e secondo boot senza duplicati.
- `task-7-native-recovery-final-review.md` per la review indipendente completa; query native `task-7-native-audit-runtime-*`.

Artefatti verificati il 28 ottobre:

| Artefatto locale | SHA-256 |
| --- | --- |
| `android/app/build/outputs/apk/debug/app-debug.apk` | `0DAB670A3B835832E9E905FBD2C9DEDFE74D371D7FD03A05754ED115701CB096` |
| `android/app/build/outputs/bundle/release/app-release.aab` | `73F4930A6588A67893DDAAFC300614F934CD72C56AC17549A7D056662E6958FD` |

I log ignorati e gli artefatti di build non fanno parte del commit di questo report. Le modifiche estranee dell’editor e l’analisi UI concorrente sono state preservate.
