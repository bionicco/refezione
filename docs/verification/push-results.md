# Risultati P8 — capacità Firestore (simulazione locale)

Questa pagina registra le prove storiche a 10 minuti. Per la cadenza attuale di 30 minuti vedere i [risultati del 9 dicembre](../operations/2026-12-03-push-release-handoff.md#stima-a-30-minuti).

Sezione prodotta dalla simulazione accelerata locale di P8. Non contiene prove con servizi reali (FCM, Calendar, Firestore di produzione, dispositivi): quelle restano da fare. Backend: `refezione-be` branch `feat/push-notifications`, base `568d95b`; lo script e il comando npm sono nel commit backend `test: simulate push capacity on the Firestore emulator`. La stima da confrontare è [push-capacity.md](push-capacity.md) (P3).

## Metodo

Comando (dal repository backend, JDK locale nel `PATH`): `npm.cmd run sim:capacity`. Opzioni via variabili d'ambiente: `SIM_DAYS` (default 14), `SIM_JITTER_S` (ritardo del cron dopo il confine dei 10 minuti, default 0), `SIM_OVERLAP=1`, `SIM_START`, `SIM_FCM_DOWN`, `SIM_OUT`. Lo script è `scripts/push-capacity-simulation.ts`, lanciato con Vitest e un config dedicato: non fa parte di `npm test`. Usa solo l'emulatore Firestore, progetto `demo-refezione-push`, senza rete né credenziali, e rifiuta di partire altrove.

- **Reale:** `dispatchNotifications`, `createDeliveryStore` e `getPushFirestore` del backend, contro l'emulatore Firestore. La pulizia (massimo 50 per tick) gira come in produzione, alla fine di ogni tick.
- **Finto:** orologio (l'istante `now` passato al dispatcher), `readMenu`, `send` (FCM). Nessun Google Calendar, nessun FCM.
- **Finestra:** lunedì 19 ottobre 2026 00:00 – domenica 1 novembre 2026 24:00, ora di Roma, cioè **14 giorni, 2.022 tick da 10 minuti**. Include il cambio ora del 25 ottobre (giorno di 25 ore, 150 tick). Sono 14 giorni e non 7 perché i log durano 7 giorni: in una finestra di soli 7 giorni la pulizia non cancellerebbe nulla e il regime non sarebbe misurato. I primi 7 giorni (19–25 ottobre) sono la simulazione richiesta; i giorni 8–14 mostrano la pulizia a regime.
- **Calendari finti, 2 scuole.** Scuola 1: menu nei giorni feriali dal 12 ottobre al 6 novembre, quindi buco (GAP) ogni sabato e domenica. Scuola 2: ultimo menu venerdì 16 ottobre, quindi EXHAUSTED dall'inizio della finestra (avviso inviato una volta per canale). Il 27 ottobre alle 08:00 (orologio simulato) escono i menu del 28–30 ottobre: riarmo, poi GAP e MENU. Dal sabato 31 ottobre è di nuovo EXHAUSTED: secondo avviso con nuova epoca. I log dell'avviso del 19 ottobre scadono e vengono cancellati il 26 ottobre mentre il cursore è ancora EXHAUSTED.
- **FCM finto:** accetta tutto, con errori iniettati: RETRYABLE una volta, due volte, mai recuperabile (4 tentativi, poi EXPIRED), su un avviso, nell'ora ambigua del cambio ora; e un UNKNOWN. Un'ulteriore prova (D) fa fallire ogni invio in un giorno intero.
- **Scenari eseguiti** (stesso codice, stato Firestore azzerato a ogni esecuzione):
  - **A, riferimento prudente:** cron esattamente sul confine dei 10 minuti (`SIM_JITTER_S=0`): ogni slot è osservato 4 volte nei 30 minuti, come nell'ipotesi P3. 14 giorni.
  - **B, cron realistico:** 20 secondi di ritardo (`SIM_JITTER_S=20`): 3 osservazioni per slot. 14 giorni.
  - **C, sovrapposizione:** due dispatcher in parallelo a ogni tick (cron doppio, redeploy). 1 giorno (19 ottobre).
  - **D, FCM giù tutto il giorno:** ogni invio fallisce RETRYABLE il 28 ottobre (tutte e due le scuole con menu), poi ripresa. 2 giorni.

### Cosa viene contato e come

L'istanza `Firestore` è avvolta in un Proxy che registra le chiamate fatte dall'adapter (il Proxy è solo nello script, il codice di prodotto non è toccato):

| Contatore | Regola |
| --- | --- |
| Letture | 1 per ogni `tx.get(documento)`, anche se il documento non esiste. Per ogni query (`get`): numero di documenti restituiti, minimo 1 (una query vuota costa 1). Le letture di un tentativo di transazione poi abortito sono contate (sono fatturate). |
| Scritture | 1 per ogni `set`/`update` della transazione o del batch, contate solo se la transazione (nell'ultimo tentativo) arriva al commit. Le scritture bufferizzate in un tentativo abortito non sono contate. |
| Cancellazioni | 1 per ogni `delete` del batch di pulizia o di una transazione, a commit riuscito. |
| Transazioni / re-run | Tentativi totali meno chiamate a `runTransaction` = ri-esecuzioni della funzione per contesa (colonna "re-run"). |
| Retry FCM | Invii successivi al primo per lo stesso `deliveryId` (log RETRYABLE riprovato). Sono distinti dai re-run delle transazioni. |
| Documenti | Documenti nelle due collezioni a fine giornata (`pushDeliveries` = log, `pushChannelAvailability` = cursori), letti fuori dal contatore. |
| Byte letti | Dimensione stimata dei documenti restituiti (nome + campi, senza indici); base per un'idea dell'egress. |

Non contati, perché l'adapter non li usa: `collection().add/count/stream`, `onSnapshot`, `get/set` diretti su un riferimento (lo script lancia un errore se chiamati).

## Risultati — scenario A (riferimento prudente, 4 osservazioni per slot)

| Giorno | tick | letture | scritture | cancellaz. | transaz. | re-run | FCM accettati | retry FCM | avvisi | log | cursori | max op/tick |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 19 ott | 144 | 5.615 | 3.753 | 0 | 2.884 | 0 | 576 | 1 | 285 | 579 | 576 | 101 |
| 20 ott | 144 | 5.040 | 2.880 | 0 | 2.592 | 0 | 288 | 0 | 0 | 867 | 576 | 55 |
| 21 ott | 144 | 5.041 | 2.882 | 0 | 2.593 | 0 | 288 | 1 | 0 | 1.155 | 576 | 58 |
| 22 ott | 144 | 5.042 | 2.884 | 0 | 2.594 | 0 | 288 | 2 | 0 | 1.443 | 576 | 58 |
| 23 ott | 144 | 4.326 | 2.592 | 0 | 2.448 | 0 | 144 | 0 | 0 | 1.587 | 576 | 51 |
| 24 ott (sab) | 144 | 3.606 | 2.304 | 0 | 2.304 | 0 | 0 | 0 | 0 | 1.587 | 576 | 44 |
| 25 ott (dom, cambio ora) | 150 | 4.516 | 2.690 | 33 | 2.545 | 0 | 144 | 1 | 0 | 1.698 | 576 | 73 |
| 26 ott | 144 | 5.448 | 2.880 | 558 | 2.592 | 0 | 288 | 0 | 0 | 1.428 | 576 | 64 |
| 27 ott | 144 | 4.902 | 3.084 | 288 | 2.694 | 0 | 386 | 3 | 0 | 1.527 | 576 | 66 |
| 28 ott | 144 | 5.466 | 3.456 | 288 | 2.880 | 0 | 575 | 0 | 0 | 1.815 | 576 | 66 |
| 29 ott | 144 | 5.466 | 3.456 | 282 | 2.880 | 0 | 576 | 0 | 0 | 2.109 | 576 | 66 |
| 30 ott | 144 | 4.758 | 3.312 | 138 | 2.736 | 0 | 432 | 0 | 144 | 2.403 | 576 | 60 |
| 31 ott (sab) | 144 | 3.894 | 2.736 | 6 | 2.448 | 0 | 144 | 0 | 144 | 2.541 | 576 | 49 |
| 1 nov (dom) | 144 | 4.315 | 2.592 | 138 | 2.448 | 0 | 144 | 0 | 0 | 2.547 | 576 | 51 |
| **Totale 14 giorni** | 2.022 | **67.435** | **41.501** | **1.731** | 36.638 | 0 | 4.273 | 8 | 573 | | | 101 |
| di cui primi 7 giorni | 1.014 | 33.186 | 19.985 | 33 | | | | | | | | |

Per tick (media / massimo): letture 33,4 / 51; scritture 20,5 / 50; cancellazioni 0,9 / 13; operazioni totali, massimo 101. La pulizia non ha mai raggiunto il tetto di 50 documenti per tick (massimo 13).

Documenti a fine finestra: 2.547 log e 576 cursori, circa 1,3 MiB stimati senza indici. A regime con entrambe le scuole con menu ogni giorno: circa 7 × 576 + 576 ≈ 4.600 documenti (circa 2 MiB stimati senza indici; gli indici automatici sui campi richiedono la misura nel progetto reale).

### Confronto con le quote Spark (riferimento A)

Quote giornaliere come riportate in push-capacity.md: 50.000 letture, 20.000 scritture, 20.000 cancellazioni; obiettivo prudenziale 25% = 12.500 / 5.000 / 5.000. Le quote Spark non sono state riverificate in questa prova.

| Scenario | Letture/giorno (max) | Scritture/giorno (max) | Cancellazioni/giorno (max) | Esito rispetto al 25% |
| --- | ---: | ---: | ---: | --- |
| A: 4 osservazioni, giorno peggiore (19 ott, avvisi) | 5.615 = 11,2% | 3.753 = 18,8% | 558 = 2,8% | sotto il 25% |
| A: giorno feriale con due scuole (28–29 ott) | 5.466 = 10,9% | 3.456 = 17,3% | 282–288 = 1,4% | sotto il 25% |
| B: 3 osservazioni, giorno peggiore (19 ott) | 4.465 = 8,9% | 3.175 = 15,9% | 560 = 2,8% | sotto il 25% |
| B: giorno feriale con due scuole (28–29 ott) | 4.314 = 8,6% | 2.880 = 14,4% | 282 = 1,4% | sotto il 25% |
| C: sovrapposizione 2×, 1 giorno | 8.691 = 17,4% | 3.753 = 18,8% | 0 | sotto il 25%, letture +55% |
| **D: FCM giù per un giorno intero** | 7.041 = 14,1% | **6.894 = 34,5%** | 0 | **scritture sopra il 25%** |

Egress stimato: nel riferimento A si leggono al massimo circa 1,7 MB al giorno (documenti restituiti), circa 51 MB al mese contro 10 GiB di egress mensile. Con la misura emulata l'ordine di grandezza è molto sotto la quota; il valore reale dipende da indici e overhead di rete.

## Confronto con la stima P3

| Voce | P3 | Misurato (giorno pieno, A) | Nota |
| --- | --- | --- | --- |
| Osservazioni al giorno | 2.304 | 2.304 | uguale (B: 1.728) |
| Letture | 4.752–5.328 | 5.466 | **+2,6% sul limite alto.** La stima non includeva la lettura del log in `finish`: 576 letture/giorno in più. Il resto: 2.304 cursori + 2.304 log + pulizia (144 query vuote + documenti trovati). |
| Scritture | fino a 3.456 | 3.456 | esatto: 2.304 cursori + 576 claim + 576 esiti. |
| Cancellazioni | 576 | 282–288 nella finestra | 576 a regime; qui scuola 2 era EXHAUSTED nella prima settimana e ha creato solo la metà dei log. |
| Re-run transazioni (2× ipotizzato) | fino a +4.608 letture | 0 in sequenza; **+3.076 letture (+55%) e 317 re-run** con due dispatcher in parallelo per un giorno | con i due dispatcher la seconda esecuzione costa letture ma non scrive: scritture identiche. |
| Rifiuto generalizzato FCM | può superare il 25% delle scritture | **34,5%** (6.894) misurato | conferma l'avvertenza P3. |

Contributo maggiore: **il cursore**. Ogni osservazione (anche di uno slot già terminale o di un GAP) legge cursore e log e riscrive il cursore perché cambia `observedAt`: 2.304 scritture su 3.456 (67%) e 4.608 letture su 5.466 (84%) di un giorno pieno. È la ripetizione dello stesso slot a ogni tick per 30 minuti (3 o 4 volte). Nel caso FCM giù pesano anche claim ed esiti per ogni tentativo (circa 3 letture e 3 scritture per tentativo): 2.304 + 2.292 + 2.295 = 6.891 scritture. Nessun intervento sul codice di prodotto è stato fatto: è un'osservazione per decidere se accettare il margine (scritture al 17–19% in uso normale, 34,5% in un'interruzione FCM di un giorno intero) o ridurre le osservazioni ripetute.

## Verifiche funzionali emerse dalla simulazione

- **Cursori conservati dopo la cancellazione dei log:** a fine finestra sono 576 su 576 canali. I log dell'avviso del 19 ottobre sono stati cancellati il 26 ottobre mentre il canale era ancora EXHAUSTED: nessun avviso ripetuto il 26–27 ottobre (colonna "avvisi" a 0).
- **Riarmo:** il 27 ottobre alle 08:00 l'uscita di nuovi menu fa passare i canali della scuola 2 a GAP/MENU e gli invii riprendono (386 il 27, 575 il 28 ottobre). Il secondo esaurimento (30–31 ottobre) invia un nuovo avviso per canale (144 + 144), una sola volta.
- **Cambio ora 25 ottobre:** 150 tick, 144 invii, nessun doppio invio nell'ora 02:00 ripetuta (stessa chiave di consegna, il secondo 02:30 è un SKIP).
- **Retry/UNKNOWN:** RETRYABLE riprovato al tick successivo; con 4 osservazioni il limite di 4 tentativi porta a EXPIRED; l'UNKNOWN non è mai stato reinviato; nessun `deliveryId` accettato due volte in tutte le esecuzioni.
- **Avvio:** i primi tick della finestra includono slot "del giorno prima" (18 ottobre, 23:30–23:50) di scuola 2 con TTL già scaduto: 3 canali (A) o 2 (B) segnano EXPIRED e non inviano l'avviso (285 e non 288 il 19 ottobre). È un artefatto dell'avvio a mezzanotte, non un difetto.

## Assunzioni e limiti onesti

- **Emulatore, non fatturazione.** I contatori sono le operazioni logiche dell'adapter secondo le regole sopra. La fatturazione reale di Google può differire: letture del cursore/log in transazione, query vuote e transazioni abortite sono modellate come detto, ma i retry interni dell'SDK/gRPC (UNAVAILABLE, riprovati senza ri-esecuzione della funzione) non sono visibili dallo script e non sono contati; non sono fatturati necessariamente allo stesso modo.
- **Contesa.** L'emulatore non riproduce il comportamento di contesa del Firestore di produzione (blocchi pessimistici, ABORTED e attese). I 317 re-run dello scenario C sono un ordine di grandezza, non una previsione.
- **Nessun Calendar/FCM reale.** I calendari sono sintetici (solo menu feriali, nessuna festività infrasettimanale, nessun errore Calendar iniettato); `readMenu` è stato chiamato circa 580 volte al giorno in sequenza dal dispatcher (non è quota Firestore). FCM finto accetta o fallisce come da regole; timeout reali, retry dell'SDK Messaging e topic non sono misurati.
- **Una sola configurazione di carico:** 2 scuole, 144 orari, 2 offset. Dimensione dei documenti e byte letti sono stime senza indici. Il numero di iscritti non incide sulle operazioni Firestore per costruzione.
- **Non misurato:** uso già presente nel progetto Firebase scelto, quote effettive del database gratuito, indici, egress reale, tempi di risposta (la simulazione dura circa 2 minuti per giorno simulato sull'emulatore, non rappresentativo della latenza in produzione).
- **Cadenza del cron.** Il riferimento A (4 osservazioni) vale solo se il cron parte esattamente sul confine dei 10 minuti; ogni ritardo positivo porta a 3 osservazioni (scenario B). Se la cadenza reale fosse più frequente di 10 minuti, le operazioni salirebbero in proporzione.
