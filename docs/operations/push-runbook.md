# Runbook push notifiche (backend dispatch)

Stato: **solo documentazione**. Nessun job cron-job.org, deploy, variabile o credenziale e' stato attivato o creato da questo documento. L'attivazione richiede i gate della sezione "Prima dell'attivazione".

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
| Pianificazione | `*/10 * * * *` (fuso Europe/Rome, ogni 10 minuti) |
| Header | `Authorization: Bearer <segreto>` |
| Body | vuoto (oppure `{}`) |
| Timeout richiesta | 30 s (limite del servizio): il backend si ferma entro 25 s |
| Notifiche | avviso su errore (risposta non 2xx, quindi anche 503) e avviso su disattivazione automatica del job dopo fallimenti consecutivi |
| Salvataggio risposta | abilitato per leggere i contatori in caso di allarme |

Il job e' unico: non creare un secondo job per `test` e `prod` sullo stesso backend. Il segreto va generato casualmente, conservato solo nel gestore segreti/cron-job.org e ruotato aggiornando insieme Vercel e cron-job.org.

## Prima dell'attivazione (gate)

1. Verificare il timeout effettivo della funzione Vercel del piano in uso: deve essere maggiore di 25 s. Altrimenti abbassare `PUSH_DISPATCH_BUDGET_MS` (minimo 6000) e segnalare che il lavoro minimo potrebbe non rientrare; non cambiare piano automaticamente.
2. Firestore Standard con Security Rules deny-all, service account con permessi minimi (Firestore + FCM), senza Blaze/Functions.
3. Eseguire `POST` con `{"dryRun":true}` e `PUSH_SENDING_ENABLED=true` in ambiente `test`, controllare `wouldSend` e i log.
4. Solo dopo, impostare `PUSH_ENVIRONMENT=prod` e abilitare il job.

## Allarmi e interventi

- **503 `partial`**: `deferred` > 0 significa lavoro non iniziato (budget, Calendar o database in difficolta'), recuperabile al tick successivo entro 30 minuti dallo slot. `retryable` viene ritentato rispettando `Retry-After`, massimo 4 tentativi nei 30 minuti. Un Calendar non raggiungibile non genera mai l'avviso "menu esauriti".
- **`unknown` > 0**: FCM potrebbe aver accettato il messaggio (timeout dopo l'invio, claim scaduto). Non viene reinviato automaticamente: verificare i log e la console FCM; il record dura 7 giorni.
- **`failed` > 0**: rifiuto definitivo (payload/topic non valido): correggere il codice.
- **`error`/`misconfigured`**: variabile mancante o credenziali non valide; controllare le variabili senza stamparne i valori.
- **Job disattivato da cron-job.org**: riattivarlo dopo aver risolto la causa; nel frattempo le notifiche mancate oltre 30 minuti non vengono recuperate.
- **Spegnimento rapido**: `PUSH_SENDING_ENABLED=false` (o rimuoverla) e redeploy/aggiornamento env: l'endpoint risponde 200 `suspended` senza claim ne' invii. Messaggi gia' affidati a FCM possono comunque arrivare.
