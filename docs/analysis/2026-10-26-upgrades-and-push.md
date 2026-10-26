# Analisi preliminare: aggiornamenti e notifiche push

Data: 26 ottobre 2026. Stato: ricognizione e proposte da discutere; non è una specifica approvata né un piano esecutivo.

## Ambito ed evidenze

Esaminati `refezione` (Ionic/Angular/Capacitor) e `../refezione-be` (Next.js). Letti sorgenti, lockfile, configurazione Android e documentazione ufficiale; interrogato npm per versioni e vulnerabilità. Nessuna installazione, aggiornamento di librerie, modifica al codice applicativo, chiamata alle API di produzione o configurazione di servizi.

Frontend su `master`, HEAD `8d37122`; modifica preesistente a `.vscode/extensions.json` da preservare. Backend pulito alla ricognizione. Non sono stati eseguiti build o test: manca `node_modules` nel frontend. La versione Node della macchina è 24.18.0; i promemoria nei repository indicano 18.18.1. Angular 16 non supporta Node 24: per riprodurre la base serve un ambiente Node compatibile, distinto da quello obiettivo.

Il dettaglio delle dipendenze dirette, delle versioni risolte e degli audit è in [dependency-snapshot.json](./dependency-snapshot.json). Le versioni pubblicate sono una fotografia e vanno riconfermate all'esecuzione. Non equivalgono a combinazioni già provate.

## Cosa è necessario

1. **Backend Next.js:** il lockfile risolve 13.5.5. È una linea fuori supporto e l'audit segnala Next con gravità critica. Va aggiornato indipendentemente dalle push. Un semplice aggiornamento all'ultima 13.x non risolve il problema di supporto né tutti gli advisory.
2. **Android per una nuova pubblicazione Play:** il progetto punta a target/compile SDK 34. La documentazione corrente richiede API 36 per nuovi aggiornamenti di app mobile dal 31 agosto 2026; per la disponibilità delle app già pubblicate indica API 35, con eventuale estensione fino al 1 novembre 2026. Stato della scheda Play ed eventuali proroghe non verificati.
3. **Angular:** versione risolta 16.2.9, fuori supporto, con advisory anche nelle dipendenze di produzione. Le patch 16.2.x sono una mitigazione limitata, non una destinazione di manutenzione.
4. **Capacitor e toolchain:** Capacitor 5 può ancora eseguire l'app esistente e non è tecnicamente impossibile ricevere push su quella versione. Per una migrazione mantenibile conviene arrivare alla linea corrente 8 e ai plugin compatibili: comporta interventi nativi e verifica dispositivi.
5. **Credenziali backend:** nel sorgente dell'API è presente una chiave Google Calendar. Non viene riprodotta qui. Verificarne restrizioni, spostarla nella configurazione server e valutare rotazione secondo l'esposizione. Le nuove credenziali FCM devono restare solo sul server.

Fonti: [requisiti Google Play](https://support.google.com/googleplay/android-developer/answer/11926878), [supporto Angular](https://angular.dev/reference/releases), [supporto Next.js](https://nextjs.org/support-policy), [migrazione Capacitor 8](https://capacitorjs.com/docs/updating/8-0).

### Risultati audit dei lockfile

| Ambito | Totale pacchetti segnalati | Moderate | High | Critical |
| --- | ---: | ---: | ---: | ---: |
| Frontend, dipendenze di produzione | 9 | 5 | 4 | 0 |
| Frontend, incluse dipendenze di sviluppo | 106 | 29 | 60 | 6 |
| Backend, dipendenze di produzione | 4 | 0 | 3 | 1 |

Nel totale frontend sono comprese anche 11 segnalazioni low. Le sei critical del totale riguardano pacchetti transitivi della toolchain; non risultano critical nella selezione production del frontend. L'audit conta pacchetti coinvolti, non falle distinte né percorsi di attacco dimostrati. Alcuni advisory Angular riguardano SSR, che questa app non usa; altri coinvolgono compilazione, sanitizzazione o client HTTP e vanno valutati sulle funzionalità effettive. L'audit npm non copre le dipendenze native Gradle e non verifica quale versione sia realmente distribuita.

## Classificazione aggiornamenti frontend

Per “senza modifiche al codice” si intende assenza attesa di interventi sui sorgenti dell'app; restano lockfile, eventuale sincronizzazione nativa e verifiche. Non è una garanzia prima di build e prove.

| Gruppo | Versione risolta | Candidato | Impatto previsto |
| --- | --- | --- | --- |
| Angular runtime, compiler e compiler-cli | 16.2.9 | 16.2.12 come passaggio breve | Patch coordinate; presumibilmente nessun intervento funzionale. Non risolve il fuori supporto. |
| Angular CLI / build-angular | 16.2.6 | ultima 16.2.x solo come passaggio | Allineare famiglia Angular e Node; non aggiornare il solo builder alla major corrente. |
| Ionic Angular | 8.4.0 | 8.8.19 | Stessa major; nessuna migrazione obbligatoria individuata nei sorgenti. Verifica visiva di select, toggle, card, navigazione e back Android. |
| RxJS | 7.8.1 | 7.8.2 | Patch, nessuna modifica attesa. `toPromise()` è deprecato ma funziona in RxJS 7; non serve cambiare major. |
| tslib | 2.6.2 | 2.8.1 | Stessa major, nessuna modifica attesa; verificare build. |
| Capacitor Browser | 5.1.0 | 5.2.1 se si mantiene temporaneamente Capacitor 5 | Stessa major, sincronizzazione Android e prova dei link esterni. |
| Local Notifications | 5.0.6 | 5.0.8 solo se necessario nel periodo transitorio | Non investire nella migrazione alla major 8 se il plugin viene sostituito subito; conservarlo quanto serve alla cancellazione dei vecchi avvisi. |
| Ionic Storage Angular | 4.0.0 | 4.0.0 | Già corrente nel registro; nessun motivo emerso per sostituirlo. Conservare chiavi e dati esistenti. |
| rrule | 2.8.1 | 2.8.1 | Già corrente. Non cambiarlo per ragioni anagrafiche. |
| date-fns + ngx-date-fns | 2.30.0 + 10.0.1 | mantenere inizialmente; alternativa 4.4.0 + 12.0.1 | Aggiornamento coordinato e prove su locale italiano, import e date; non aggiornare i due pacchetti alla cieca. |
| Ionicons | 7.4.0 | mantenere 7.4.0; 8.1.0 opzionale | Nessuna urgenza identificata; verificare nomi, asset e resa se si cambia major. |
| Angular verso linea supportata | 16.2.9 | proposta conservativa 21.2.25; alternativa 22.2.3 | Migrazioni major per major, TypeScript/Zone/build/test/lint coordinati. Modifiche automatiche e manuali possibili. |
| Capacitor core/android/cli/ios e plugin | 5.5.0 / plugin 5.x | core 8.5.3 + plugin 8.x compatibili | Migrazione 5→6→7→8, config, Gradle/SDK, safe area, permessi e comportamento Android. |
| Ionic 9 | assente | 9.0.9 opzionale | Cambiano percorsi di import per componenti lazy, risoluzione moduli e altri contratti. Non necessario per introdurre FCM. |
| TypeScript / Zone.js | 5.0.4 / 0.13.3 | versioni previste dalla linea Angular scelta | Nessun aggiornamento indipendente a latest; Angular 21 usa TS 5.9, Angular 22 TS 6 secondo la matrice corrente. |
| ESLint / angular-eslint / typescript-eslint | 7.32 / 16.2 / 5.3 | insieme compatibile con Angular e TS scelti | Config e plugin da coordinare; non promettere aggiornamento solo lockfile. |
| @types/node | 12.20.55 | linea coerente con toolchain scelta | Tipi molto vecchi; allineamento necessario nel pacchetto toolchain, non correzione del runtime Android. |
| @ionic/angular-toolkit | 9.0.0 | linea compatibile con CLI obiettivo | Verificare schematiche/builder e generazione pagine. |
| Jasmine / Karma / ts-node e reporter | vedi snapshot | compatibili con Angular obiettivo | Nessuna necessità dimostrata di cambiare test runner. Reporter Istanbul presente ma non usato da karma.conf.js: possibile rimozione dopo verifica. |

`@capacitor/app` e Browser sono usati esplicitamente; Haptics, Keyboard e Status Bar non risultano richiamati direttamente dai sorgenti cercati. Questo non basta a dichiararli inutili: Keyboard/Status Bar possono influenzare il comportamento nativo. Valutarli durante la migrazione, senza rimozioni preventive. Il progetto contiene anche iOS: il suo aggiornamento/QA non è incluso automaticamente nell'obiettivo Android.

I peer dependency di ngx-date-fns 10.0.1 dichiarano Angular >=14 e date-fns >=2: non impongono da soli una sostituzione per aggiornare Angular. La documentazione della linea corrente collega ngx-date-fns 12 a date-fns 4. Un'alternativa per ridurre dipendenze è sostituire i due usi del pipe `dfnsFormat` con il pipe Date di Angular e locale italiano, conservando date-fns per la logica; comporta comunque modifiche e non è indispensabile.

Capacitor 8 richiede Node >=22 e porta il minimo Android da API 22 a 24: utenti Android 5.1/6 non riceverebbero quella nuova versione. L'utente ha accettato Android 7 come requisito minimo. Gradle 8.11.1 + AGP 8.10.0 del repository sono una coppia compatibile: non è stato individuato un difetto nella loro combinazione attuale. Il salto a Capacitor 8 ha propri requisiti successivi (AGP 8.13.0 / Gradle 8.14.3 nella guida corrente). Verificare JDK richiesto e aggiornamenti intermedi con le rispettive guide.

Fonti: [matrice Angular/Node/TS/RxJS](https://angular.dev/reference/versions), [migrazione Ionic 9](https://ionicframework.com/docs/updating/9-0), [ngx-date-fns](https://www.npmjs.com/package/ngx-date-fns), [compatibilità AGP 8.10](https://developer.android.com/build/releases/agp-8-10-0-release-notes).

## Aggiornamento backend

Next 13.5.5, React/React DOM 18.2.0, TS 5.2.2, ESLint 8.51.0 e eslint-config-next 13.5.5. Destinazione proposta: Next 16.x stabile e corretta per gli advisory correnti (latest osservata 16.4.3), React/React DOM e tipi compatibili. La scelta finale va verificata con le guide e la build; Next 14 è già fuori supporto e non è una destinazione consigliata.

L'API è piccola, ma il salto non è un aggiornamento senza interventi garantiti:
- verificare modifiche a fetch/caching, Route Handler, configurazione lint e build;
- sostituire `next lint` quando richiesto dalla destinazione, mantenendo un comando lint effettivo;
- preservare GET /api/refezione, parametri e forma JSON: le app precedenti continueranno a usarli;
- gestire timeout, HTTP non riusciti e risposta Calendar senza items; oggi si assume direttamente `data.items.map`;
- separare la configurazione scuole, riusandola nel futuro invio push senza duplicazioni.

Non introdurre una riscrittura del backend per questo lavoro.

## Sistema notifiche attuale

Riferimenti principali: `src/app/services/notifications.service.ts`, `settings.service.ts`, `events.service.ts`, `tab2/tab2.page.ts/html`; backend `../refezione-be/src/app/api/refezione/route.ts`.

- Le scuole scelte, i nomi personalizzati, i colori e le preferenze sono locali, tramite Ionic Storage. Non esistono account né registrazione dispositivi.
- Ogni scuola ha una propria abilitazione notifiche; esistono inoltre interruttore globale, orario globale e scelta oggi/domani.
- I minuti disponibili sono 00, 10, 20, 30, 40, 50. La UI dice “Giorno stesso” e “Giorno successivo”.
- Il servizio scarica eventi, espande ricorrenze nell'app, raggruppa le scuole e programma un avviso cumulativo per giorno. Genera anche un avviso finale per invitare ad aggiornare i dati.
- Il backend restituisce eventi Calendar grezzi; non calcola già il menu giornaliero necessario alle push.
- Nel codice locale `addDays(...)` è invocato in alcuni punti senza usarne il risultato: non applica lo spostamento atteso. Anche `checkPermissions()` viene usato come booleano anziché leggere lo stato restituito. Sono problemi osservati staticamente, non verificati su dispositivo; servono a chiarire il contratto desiderato, non ad autorizzare correzioni extra.

## Alternative per le push

### A. Topic FCM, iscrizione dal dispositivo — proposta preferita

Plugin `@capacitor-firebase/messaging` di Capawesome, che espone subscribe/unsubscribe ai topic, e Firebase Admin nel backend. Il plugin ufficiale `@capacitor/push-notifications` non espone direttamente queste operazioni: richiederebbe un'estensione nativa o endpoint backend per gestire le iscrizioni.

Il topic identifica la combinazione, per esempio `menu_v1_s1_h1230_d0`: scuola 1, ricezione 12:30, menu del giorno stesso. Secondo la semantica confermata dall'utente, d1 significa menu di domani ricevuto oggi. Nessun topic quotidiano da rinnovare ogni giorno. Un solo canale Android “Menu scolastici” può curare suono e visualizzazione: i canali Android sono distinti dai topic FCM.

Vantaggi: nessun registro utenti/token per il solo fan-out, impostazioni locali conservate, invio uguale per tutti gli iscritti alla stessa combinazione. Limiti: un avviso per scuola, niente nomi personalizzati nel testo comune, consegna approssimativa e dipendenza da rete/Google Play Services. I topic sono per informazioni pubbliche, non un confine di autorizzazione. I topic di scuole+orari non devono contenere dati personali.

### B. Plugin push ufficiale e iscrizioni gestite dal backend

L'app ottiene il token e comunica le preferenze a un endpoint protetto; Firebase Admin aggiorna i topic. Evita il plugin esterno, ma introduce protocollo dispositivi, autenticazione/antiabuso, rotazione token e sincronizzazione preferenze. Il solo spostamento delle subscribe lato server non produce un riepilogo cumulativo: per quello occorre anche inviare payload personalizzati per dispositivo.

### C. Invio diretto per dispositivo, con riepilogo di tutte le scuole

Registro persistente di token/preferenze e costruzione di un messaggio per dispositivo. Mantiene il riepilogo attuale ed eventualmente i nomi personalizzati. Aumentano dati conservati, gestione token, pulizia, autenticazione e logica di invio. Da preferire solo se mantenere un unico avviso è un requisito.

Fonti: [plugin ufficiale](https://capacitorjs.com/docs/apis/push-notifications), [Capawesome Messaging e compatibilità](https://capawesome.io/docs/sdks/capacitor/firebase/cloud-messaging/), [topic FCM](https://firebase.google.com/docs/cloud-messaging/topic-messaging).

## Vincoli comuni del progetto push

- **Scheduler:** il frontend usa l'URL Vercel, ma account, piano e configurazione effettiva non sono verificati. Vercel Hobby permette al cron nativo una sola esecuzione al giorno e non una ogni 10/30 minuti. L'utente ha scelto cron-job.org gratuito ogni 10 minuti, mantenendo il backend su Vercel e senza cambio piano. Il job chiamerà un endpoint autenticato; durata e quote effettive restano da verificare.
- **Orari:** conservare gli orari attuali implica un job ogni 10 minuti; scegliere ogni mezz'ora richiede UI e migrazione esplicita dei minuti esistenti. Non arrotondare silenziosamente.
- **Calendari:** per il job preferire query Calendar limitata al giorno con singleEvents=true, timeMin/timeMax, timezone Europe/Rome e paginazione; verificare ricorrenze, eccezioni, cancellazioni e più eventi. Confrontare fixture con il risultato dell'app. Non cambiare il JSON pubblico esistente.
- **Fuso:** cron Vercel usa UTC; data di ricezione, data del menu e slot devono essere risolti in Europe/Rome, includendo cambio ora e fine mese/anno. Gestire lo slot ripetuto in autunno e quello inesistente in primavera secondo una regola esplicita.
- **Invio:** Firebase Admin nel runtime server Node, credenziali server riservate, endpoint cron autenticato, modalità dry-run e separazione progetti/topic test-produzione. Nessun client deve poter inviare push.
- **Duplicati:** log persistente minimo per combinazione scuola/data-menu/data-ricezione/slot/politica, claim atomico ed esiti distinti per invio. Non serve una banca dati utenti per l'opzione A, ma la memoria della funzione non basta per coordinare cron concorrenti e redeploy. FCM e il registro non sono una transazione unica: non promettere exactly-once; definire come trattare il crash dopo invio prima della registrazione. Tag/identificatore stabile per ridurre doppie visualizzazioni.
- **Errori:** un calendario non disponibile non deve bloccare le altre scuole. Retry limitati solo alle combinazioni non concluse, finestra di recupero e TTL del messaggio coerenti; non consegnare domani un menu ormai scaduto.
- **App:** riconciliare topic a inizio app, cambio impostazioni, aggiunta/rimozione scuola, riattivazione e rinnovo token; serializzare i cambi e riprovare errori. Se l'utente cambia preferenze offline le vecchie iscrizioni possono restare attive fino alla riconnessione: comunicarlo nell'interfaccia.
- **Visualizzazione:** payload notification+data per la visualizzazione nativa in background; policy esplicita in foreground, click verso scuola/data, icona, canale/suono e permesso Android 13+. Non affidarsi solo a data messages e codice JavaScript con app chiusa. Verificare dimensione payload e troncamento dei menu lunghi.
- **Passaggio:** requisito aggiornato dall'utente: conservare gli avvisi locali anche dopo l'aggiornamento, senza aprire l'app. Al primo avvio una modale spiega il nuovo sistema e chiede consenso; nessuna cancellazione automatica prima del passaggio autorizzato. Verificare compatibilità nativa dei receiver/dati/allarmi fra plugin 5 e 8 e il caso di riavvio prima dell'apertura. La sola presenza della libreria non dimostra continuità. In caso di rinvio/diniego continua anche l'intera ripianificazione locale, con attivazione push successiva dalle impostazioni.
- **Menu assente:** distinguere il giorno vuoto con menu successivi dall'esaurimento dei dati. Nel primo caso nessun avviso; nel secondo inviare una sola notifica per canale/periodo, poi riprendere automaticamente quando tornano menu futuri. Lo stato del warning resta oltre la pulizia dei log di 7 giorni. Errori o ricerche incomplete non sono prova di esaurimento.
- **Precisione:** l'ora è l'obiettivo di spedizione; FCM topic è ottimizzato per diffusione, non puntualità. Offline, Doze e force-stop incidono sulla consegna.

Fonti: [limiti cron Vercel](https://vercel.com/docs/cron-jobs/usage-and-pricing), [gestione cron e sicurezza](https://vercel.com/docs/cron-jobs/manage-cron-jobs), [cron UTC](https://vercel.com/docs/cron-jobs), [Calendar events.list](https://developers.google.com/workspace/calendar/api/v3/reference/events/list), [ricezione Android](https://firebase.google.com/docs/cloud-messaging/android/receive-messages).

## Come separare i due futuri piani

Queste sono tracce per decidere il perimetro, non istruzioni di implementazione approvate.

### Aggiornamenti

1. Riproduzione della build attuale con Node compatibile, acquisizione evidenze Android e fixture dei menu.
2. Messa in sicurezza backend su linea supportata, preservando API per i vecchi client.
3. Aggiornamenti frontend a basso impatto, separati dagli altri salti per isolare regressioni.
4. Angular major per major fino alla linea scelta, toolchain coerente; preservare NgModule e rilevamento cambiamenti compatibile, senza imporre signals/standalone/zoneless.
5. Capacitor major per major fino a 8, SDK 36, plugin, manifest, safe area e verifica upgrade in-place con dati esistenti.
6. Build web e Android release, lint, test significativi, prova dispositivo e distribuzione interna. Audit finale con valutazione dei residui, revisione dell'intera modifica e procedura di rollback compatibile con i dati.

Scelta confermata dall'utente: percorso conservativo Angular 21 + Ionic 8 aggiornato + Capacitor 8. Il percorso alternativo Angular 22/Ionic 9 allunga il supporto ma aggiunge migrazioni UI/toolchain ed è escluso da questa tranche.

### Notifiche

1. Confermare semantica dei giorni, granularità oraria, avviso per scuola/riepilogo e gestione menu mancanti.
2. Scegliere plugin, Firebase, scheduler e persistenza minima; definire contratti topic/payload e migrazione.
3. Backend: risoluzione menu giornaliero testabile, invio FCM dry-run, claim/esiti persistenti, protezione cron, recupero errori.
4. App: permessi, token, riconciliazione iscrizioni, aggiornamento impostazioni e navigazione dal messaggio.
5. Transizione dalle notifiche locali e prove della migrazione di preferenze/avvisi.
6. Verifica reale con due dispositivi e due scuole, background/app terminata, negazione permessi, offline, cambio scuola/orario, rinnovo token, date/ricorrenze/cancellazioni, invocazioni cron duplicate, errori sorgente e cambio ora.
7. Attivazione graduale monitorata, possibilità di sospendere gli invii dal server e verifica indipendente prima del rilascio.

Dipendenza consigliata: fissare prima la base nativa obiettivo; non implementare le push su plugin Capacitor 5 per poi riscriverle subito. Le due consegne restano separabili.

## Decisioni confermate nella discussione

- Mantenere le due scelte attuali: menu di oggi oppure menu di domani ricevuto oggi, all'orario scelto. Nessun menu di ieri.
- Una notifica per scuola è accettata; privilegiare la semplicità rispetto al riepilogo unico.
- Non usare strumenti a pagamento né aggiornare il piano Vercel per lo scheduler.
- Usare cron-job.org con un solo job ogni 10 minuti, mantenendo gli orari già disponibili nell'app e il backend su Vercel.
- Percorso di aggiornamento conservativo: Angular 21, Ionic 8 aggiornato e Capacitor 8.
- Android 7/API 24 come requisito minimo accettato.
- Continuità locale senza primo avvio, modale di consenso al passaggio push e revisione di icona/formattazione notifiche.
- Firestore entro i limiti gratuiti, recupero entro 30 minuti e avviso in-app in foreground accettati.
- Avviso una tantum quando finiscono tutti i dati futuri, con ripresa automatica quando tornano disponibili.
- “Non ora” o mancata autorizzazione alle push conserva il sistema locale completo, inclusa la ripianificazione; attivazione push successiva dalle impostazioni.

## Scheduler gratuiti: confronto preliminare

Un solo job chiama un endpoint protetto del backend Vercel; il backend decide quali topic servire. Non serve un job per scuola o utente. La frequenza confermata di 10 minuti significa 144 chiamate al giorno e conserva gli orari già salvati.

| Opzione | Condizioni gratuite verificate | Compromesso |
| --- | --- | --- |
| cron-job.org | Servizio gratuito, frequenza fino a un minuto, header HTTP personalizzati, storico e avvisi di errore | Scelta confermata dall'utente. Configurazione semplice, nessun codice scheduler da distribuire. Timeout richiesta 30 secondi, nessuna garanzia di puntualità, possibile disattivazione dopo oltre 25 errori consecutivi. Verificare la durata del job. |
| Upstash QStash Free | 1.000 tentativi di consegna/giorno e 10 schedule attive; supporta schedule cron | Un solo schedule ogni 10 minuti usa 144 tentativi iniziali/giorno; i retry consumano altra quota. Più adatto se si desiderano retry e gestione consegne integrati, con verifica della firma nel backend. |
| Cloudflare Workers Free | Cron Trigger disponibili, massimo 5 per account nella documentazione consultata; 100.000 richieste/giorno e 10 ms CPU/invocazione | Un piccolo Worker deve essere distribuito per chiamare Vercel; il lavoro applicativo resta sul backend. Utile se si usa già Cloudflare, ma introduce codice e un secondo deployment. |

Le chiamate esterne consumano comunque le normali quote e i limiti delle funzioni Vercel. La gratuità dello scheduler non dimostra ancora la gratuità dell'intero sistema: scegliere anche la persistenza minima entro un piano gratuito e verificare le quote effettive del progetto. L'endpoint non deve esporre la chiave nel suo URL; preferire un segreto nell'header. I ritardi e gli invii duplicati restano da gestire nel backend.

Fonti verificate durante la discussione: [cron-job.org FAQ](https://cron-job.org/en/faq/), [QStash pricing](https://upstash.com/pricing/qstash), [QStash schedules](https://upstash.com/docs/qstash/features/schedules), [Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits/), [Cloudflare cron](https://developers.cloudflare.com/workers/configuration/cron-triggers/).

## Design proposti e stato successivo

I due design separati sono stati approvati dall'utente nella conversazione del 26 ottobre 2026:
- [Aggiornamento conservativo](../superpowers/specs/2026-10-26-dependency-upgrade-design.md).
- [Notifiche push](../superpowers/specs/2026-10-26-push-notifications-design.md).

I documenti distinguono le scelte confermate dai dettagli del progettista. Firestore gratuito, recupero e foreground sono stati accettati; la precedente proposta di cancellazione immediata degli avvisi al primo avvio è superata dal consenso esplicito e dalla continuità locale. È confermato che “Non ora” conserva l'intera ripianificazione locale, non soltanto gli avvisi pendenti. Piano/configurazione Vercel, Firebase esistente o nuovo e credenziali sono gate esterni dell'esecuzione. Nessuna installazione o modifica applicativa è stata eseguita.

Piani esecutivi prodotti con writing-plans, da revisionare prima dell'implementazione:
- [Aggiornamenti](../superpowers/plans/2026-10-26-dependency-upgrade.md): U1–U6, consegna autonoma con locali ancora funzionanti.
- [Notifiche push](../superpowers/plans/2026-10-26-push-notifications.md): P1–P8, successivo alla base aggiornata; mantiene LOCAL per chi rimanda e distingue prove automatiche, dispositivi, servizi reali e attivazione.
