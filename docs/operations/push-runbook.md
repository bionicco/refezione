# Runbook push notifiche (backend dispatch)

Questo runbook riguarda il collaudo con `PUSH_ENVIRONMENT=test`. Lo stato del rilascio è nel [passaggio di consegne](2026-12-03-push-release-handoff.md).

## Endpoint

`POST https://<dominio-backend>/api/notifications/dispatch`

- Header obbligatorio: `Authorization: Bearer <NOTIFICATIONS_CRON_SECRET>` (segreto casuale, almeno 32 caratteri). Senza o errato: 401, senza accesso a Firebase/Calendar/FCM.
- Body: vuoto oppure `{"dryRun": true|false}`, massimo 1 KiB. Altre chiavi (`now`, `topic`, `environment`, ...) = 400; oltre 1 KiB = 413. Metodo diverso da POST = 405.
- `dryRun: true` legge Calendar e Firestore ma non invia ne' scrive nulla; utile per verificare la catena dopo aver impostato `PUSH_SENDING_ENABLED=true`.
- Risposte: 200 `completed`/`suspended`; 503 `partial` (con contatori `retryable`, `unknown`, `failed`, `deferred`, `stopReason`) o `error` (`misconfigured`/`unavailable`). I log sono una riga JSON con soli contatori e `runId`, mai payload, token o credenziali.

## Variabili server (solo nomi, valori in Vercel)

`GOOGLE_CALENDAR_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `NOTIFICATIONS_CRON_SECRET`, `PUSH_ENVIRONMENT` (`test` o `prod`), `PUSH_SENDING_ENABLED` (solo `true` abilita; default spento), `PUSH_DISPATCH_BUDGET_MS` (opzionale, 6000-25000, default 25000), `PUSH_ANDROID_DATA_ONLY` (opzionale, default `false`; nel collaudo impostarlo solo in Preview `test`).

## Rollout opzionale data-only Android

`PUSH_ANDROID_DATA_ONLY=true` abilita il payload data-only ad alta priorità. Non abilitarlo finché tutti i destinatari non hanno aggiornato la build Android interna compatibile: i client precedenti possono non visualizzare una notifica data-only. Topic membership, idempotenza e frequenza cron restano invariati; la modalità non crea nuovi destinatari né un secondo job.

Ordine obbligatorio: (1) distribuire il backend Preview con il flag spento; (2) aggiornare l’app interna dei tester preservando preferenze e iscrizioni; (3) solo dopo la conferma di tutti i destinatari impostare `PUSH_ANDROID_DATA_ONLY=true` e ridistribuire Preview; (4) se cron-job.org è puntato a un deployment specifico, verificare che punti al nuovo deployment. Usare anche qui il collaudo one-shot pianificato con `POST {}` e senza `dryRun`. Per rollback, reimpostare `PUSH_ANDROID_DATA_ONLY=false`, ridistribuire e ripuntare il job se necessario.

## Configurazione cron-job.org (da creare solo all'attivazione)

Un solo job:

| Campo | Valore |
| --- | --- |
| URL | `https://<dominio-backend>/api/notifications/dispatch` |
| Metodo | POST |
| Pianificazione | `0,30 * * * *` (fuso `Europe/Rome`, ai minuti `:00` e `:30`) |
| Header | `Authorization: Bearer <segreto>` |
| Body | vuoto (oppure `{}`) |
| Timeout richiesta | 30 s (limite del servizio). Il budget applicativo è di 25 s per impostazione predefinita |
| Notifiche | avviso su errore (risposta non 2xx, quindi anche 503) e avviso su disattivazione automatica del job dopo fallimenti consecutivi |
| Salvataggio risposta | abilitato per leggere i contatori in caso di allarme |

Il job e' unico: non creare un secondo job per `test` e `prod` sullo stesso backend. Il segreto va generato casualmente, conservato solo nel gestore segreti/cron-job.org e ruotato aggiornando insieme Vercel e cron-job.org.

Una volta superati i controlli sotto, aggiornare a `0,30` i minuti del job di dispatch di test se esiste già. Conservare URL, intestazioni e stato di attivazione. Controllare le prossime due esecuzioni nel pannello. Un job ogni mezz’ora ha 48 esecuzioni in una giornata di 24 ore, prima di prove manuali o retry.

### Prima esecuzione reale: un solo slot pianificato

Il primo invio reale non va temporizzato manualmente da PowerShell e non va eseguito con `dryRun`. Dopo i gate, configurare nello stesso job cron-job.org del Preview una sola esecuzione al prossimo slot eleggibile `:00` o `:30` in `Europe/Rome`, con `POST {}` e il bearer Preview; aggiungere anche l’header di bypass Deployment Protection se il deployment lo richiede. Impostare nel pannello una scadenza, oppure una restrizione di data/ora, che impedisca esecuzioni ulteriori dopo quello slot; non creare un secondo job.

Per la configurazione deterministica usare la restrizione di data/ora e una scadenza poco dopo l’esecuzione, verificando nell’anteprima che la prossima esecuzione sia una sola: [scadenza della pianificazione cron-job.org](https://blog.cron-job.org/service/news/2023/05/07/job-schedule-expiration.html) · [API schedule](https://docs.cron-job.org/rest-api.html#jobschedule).

Prima dello slot verificare ancora `PUSH_ENVIRONMENT=test`, `PUSH_SENDING_ENABLED=true`, Production disabilitato, progetto Firebase della build e del backend, isolamento dei tester, sincronizzazione delle preferenze e quote/costi/margine reali. Dopo l’esecuzione leggere la risposta HTTP e i contatori (`sent`, `failed`, `unknown`, `deferred`, `stopReason`) dal pannello/log, quindi verificare la ricezione sul telefono. Se la risposta o la ricezione non sono confermate, lasciare il job non ricorrente e non attivare la cadenza continua. Solo con esito positivo convertire lo stesso job alla ricorrenza `0,30 * * * *` in `Europe/Rome`.

Se il deployment di collaudo usa Deployment Protection, verificare il POST pianificato con le stesse intestazioni del cron. L'[accesso per automazioni di Vercel](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation) può richiedere l'header `x-vercel-protection-bypass` oltre al bearer del dispatch. Conservare il valore come segreto insieme alle altre credenziali del job.

## Prima dell'attivazione (gate)

1. Verificare la durata massima della funzione sul deployment di collaudo. Il 3 novembre 2026 è stato osservato `Task timed out after 10 seconds`. Misurare il tempo di risposta a freddo e a caldo con margine rispetto ai 30 s del cron. Il budget applicativo limita i passaggi tra consegne e le chiamate Calendar e FCM che ricevono il segnale di interruzione. Una transazione o la pulizia Firestore già in corso può proseguire oltre il budget. Controllare anche i timeout della piattaforma nei log.
2. Firestore Standard con Security Rules deny-all, service account con permessi minimi (Firestore + FCM), senza Blaze/Functions.
3. Tenere `PUSH_SENDING_ENABLED=false` in Production. Sul deployment di collaudo verificare `PUSH_ENVIRONMENT=test` e la corrispondenza tra i progetti Firebase del server e della build Android. L’esito storico del dry-run (`wouldSend` e log) è solo evidenza preliminare: non eseguire un nuovo dry-run come gate dell’invio reale.
4. Verificare piani, consumi e margine reali secondo `AGENTS.md`. Prima di attivare il dispatch ogni mezz’ora, verificare che i tester abbiano installato la build aggiornata, confermato un orario a `:00` o `:30` e completato la sincronizzazione delle preferenze. Dopo il superamento dei controlli, attivare un solo job sul deployment di collaudo, mantenendo `PUSH_ENVIRONMENT=test`.

## Allarmi e interventi

- **503 `partial`** indica un'esecuzione incompleta. `deferred` > 0 conta il lavoro da recuperare entro 30 minuti dallo slot. `stopReason=STORE_ERROR` può indicare che l'esito di un invio è rimasto da salvare anche con `deferred=0`. Il claim scaduto passa a `UNKNOWN` per evitare un doppio invio. `retryable` può essere recuperato entro 30 minuti rispettando `Retry-After`, con un massimo di 4 tentativi. Con il job ogni mezz’ora, un ritardo al tick successivo può portare lo slot precedente fuori dalla finestra di recupero. Un Calendar non raggiungibile non genera mai l'avviso "menu esauriti".
- **`unknown` > 0**: FCM potrebbe aver accettato il messaggio (timeout dopo l'invio, claim scaduto). Non viene reinviato automaticamente: verificare i log e la console FCM; il record dura 7 giorni.
- **`failed` > 0**: rifiuto definitivo (payload/topic non valido): correggere il codice.
- **`error`/`misconfigured`**: variabile mancante o credenziali non valide; controllare le variabili senza stamparne i valori.
- **Job disattivato da cron-job.org**: riattivarlo dopo aver risolto la causa; nel frattempo le notifiche mancate oltre 30 minuti non vengono recuperate.
- **Spegnimento rapido**: `PUSH_SENDING_ENABLED=false` (o rimuoverla) e redeploy/aggiornamento env: l'endpoint risponde 200 `suspended` senza claim ne' invii. Messaggi gia' affidati a FCM possono comunque arrivare.
