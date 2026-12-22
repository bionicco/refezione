# Memoria del progetto

## Verifica obbligatoria di consumi, quote e costi

Richiesta del 3 novembre 2026: prima di dichiarare conclusa **ogni fase di
lavorazione**, anche intermedia e compreso il lavoro sulle notifiche ancora in
corso, verificare che il sistema resti entro i limiti dei piani dei servizi usati.
La verifica riguarda frontend, backend `../refezione-be` e infrastruttura.

- Identificare tutti i servizi coinvolti e i piani effettivamente attivi.
  Verificare limiti e prezzi aggiornati nelle fonti ufficiali e consumi nelle
  console disponibili; non assumere che vecchie quote o il piano gratuito siano
  ancora applicabili.
- Google Calendar: contare le chiamate per recuperare gli eventi, includendo
  app, API pubbliche, dispatch, paginazione, ricerche future, polling e retry.
  Valutare cache, riuso delle risposte e deduplicazione dove gli accessi sono
  ripetuti; verificare quote per progetto/utente e picchi di richieste.
- Vercel: verificare invocazioni, durata e risorse delle funzioni, traffico,
  trasferimento dati, build e limiti del piano pertinenti alla fase.
- Firebase/Firestore/FCM, cron-job.org e ogni altro servizio usato: verificare
  operazioni, archiviazione, egress, frequenze, timeout e quote applicabili.
- Confrontare il consumo complessivo gia' esistente piu' quello introdotto dalla
  fase con i limiti giornalieri/mensili e di picco. Includere crescita di utenti
  e scuole, recuperi, errori, retry e job sovrapposti; indicare il margine residuo.
  Per le push mantenere anche l'obiettivo prudenziale gia' previsto dal piano:
  consumo previsto sotto il 25% di ciascuna quota Firestore.
- Registrare nei risultati della fase data, piano, fonte dei limiti, ipotesi di
  carico, consumi stimati e misurati, margine, esito e interventi necessari.
  Distinguere stime, simulazioni e misure sui servizi reali.
- Se mancano accessi o misure, indicare la verifica come **NON VERIFICATA** e
  mantenere aperto questo requisito di chiusura: test automatici o simulazioni
  da soli non dimostrano il rispetto dei piani reali.
- Se il margine e' insufficiente, ridurre gli accessi o rivedere la soluzione
  prima della chiusura. Non abilitare fatturazione o cambiare piano senza
  autorizzazione esplicita dell'utente.

Riferimenti esistenti per le notifiche: `docs/verification/push-capacity.md`,
`docs/verification/push-results.md`, `docs/operations/push-runbook.md` e
`docs/superpowers/plans/2026-10-26-push-notifications.md`. Le loro stime e prove
non sostituiscono la verifica aggiornata di tutti i servizi a ogni fase.
