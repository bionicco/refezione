# Runbook push notifiche (backend dispatch)

Questo runbook riguarda il collaudo con `PUSH_ENVIRONMENT=test`. Lo stato del rilascio è nel [passaggio di consegne](2026-12-03-push-release-handoff.md).

## Endpoint

`POST https://<dominio-backend>/api/notifications/dispatch`

- Header obbligatorio: `Authorization: Bearer <NOTIFICATIONS_CRON_SECRET>` (segreto casuale, almeno 32 caratteri). Senza o errato: 401, senza accesso a Firebase/Calendar/FCM.
- Body: vuoto oppure `{"dryRun": true|false}`, massimo 1 KiB. Altre chiavi (`now`, `topic`, `environment`, ...) = 400; oltre 1 KiB = 413. Metodo diverso da POST = 405.
- `dryRun: true` legge Calendar e Firestore ma non invia ne' scrive nulla; utile per verificare la catena dopo aver impostato `PUSH_SENDING_ENABLED=true`.
- Risposte: 200 `completed`/`suspended`; 503 `partial` (con contatori `retryable`, `unknown`, `failed`, `deferred`, `stopReason`) o `error` (`misconfigured`/`unavailable`). I log sono una riga JSON con soli contatori e `runId`, mai payload, token o credenziali.

## Variabili server (solo nomi, valori in Vercel)

`GOOGLE_CALENDAR_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `NOTIFICATIONS_CRON_SECRET`, `PUSH_ENVIRONMENT` (`test` o `prod`), `PUSH_SENDING_ENABLED` (solo `true` abilita; default spento), `PUSH_DISPATCH_BUDGET_MS` (opzionale, 6000-25000, default 25000).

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

Se il deployment di collaudo usa Deployment Protection, verificare il dry run con le stesse intestazioni del cron. L'[accesso per automazioni di Vercel](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation) può richiedere l'header `x-vercel-protection-bypass` oltre al bearer del dispatch. Conservare il valore come segreto insieme alle altre credenziali del job.

## Prima dell'attivazione (gate)

1. Verificare la durata massima della funzione sul deployment di collaudo. Il 3 novembre 2026 è stato osservato `Task timed out after 10 seconds`. Misurare il tempo di risposta a freddo e a caldo con margine rispetto ai 30 s del cron. Il budget applicativo limita i passaggi tra consegne e le chiamate Calendar e FCM che ricevono il segnale di interruzione. Una transazione o la pulizia Firestore già in corso può proseguire oltre il budget. Controllare anche i timeout della piattaforma nei log.
2. Firestore Standard con Security Rules deny-all, service account con permessi minimi (Firestore + FCM), senza Blaze/Functions.
3. Tenere `PUSH_SENDING_ENABLED=false` in Production. Sul deployment di collaudo verificare `PUSH_ENVIRONMENT=test` e la corrispondenza tra i progetti Firebase del server e della build Android. In questo deployment abilitare `PUSH_SENDING_ENABLED=true` per eseguire il `POST` autenticato con `{"dryRun":true}` e controllare `wouldSend` e i log.
4. Verificare piani, consumi e margine reali secondo `AGENTS.md`. Prima di attivare il dispatch ogni mezz’ora, verificare che i tester abbiano installato la build aggiornata, confermato un orario a `:00` o `:30` e completato la sincronizzazione delle preferenze. Dopo il superamento dei controlli, attivare un solo job sul deployment di collaudo, mantenendo `PUSH_ENVIRONMENT=test`.

## Allarmi e interventi

- **503 `partial`** indica un'esecuzione incompleta. `deferred` > 0 conta il lavoro da recuperare entro 30 minuti dallo slot. `stopReason=STORE_ERROR` può indicare che l'esito di un invio è rimasto da salvare anche con `deferred=0`. Il claim scaduto passa a `UNKNOWN` per evitare un doppio invio. `retryable` può essere recuperato entro 30 minuti rispettando `Retry-After`, con un massimo di 4 tentativi. Con il job ogni mezz’ora, un ritardo al tick successivo può portare lo slot precedente fuori dalla finestra di recupero. Un Calendar non raggiungibile non genera mai l'avviso "menu esauriti".
- **`unknown` > 0**: FCM potrebbe aver accettato il messaggio (timeout dopo l'invio, claim scaduto). Non viene reinviato automaticamente: verificare i log e la console FCM; il record dura 7 giorni.
- **`failed` > 0**: rifiuto definitivo (payload/topic non valido): correggere il codice.
- **`error`/`misconfigured`**: variabile mancante o credenziali non valide; controllare le variabili senza stamparne i valori.
- **Job disattivato da cron-job.org**: riattivarlo dopo aver risolto la causa; nel frattempo le notifiche mancate oltre 30 minuti non vengono recuperate.
- **Spegnimento rapido**: `PUSH_SENDING_ENABLED=false` (o rimuoverla) e redeploy/aggiornamento env: l'endpoint risponde 200 `suspended` senza claim ne' invii. Messaggi gia' affidati a FCM possono comunque arrivare.
