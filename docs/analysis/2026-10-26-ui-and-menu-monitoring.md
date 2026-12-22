# Nuove lavorazioni: interfaccia e pubblicazione menu

Data: 26 ottobre 2026. Stato: richieste raccolte, da definire con l'utente. Questo documento non è un design approvato né un piano esecutivo.

Ultimo aggiornamento delle decisioni: 27 ottobre 2026.

## Collegamento ai lavori esistenti

Restano distinti il [piano aggiornamenti](../superpowers/plans/2026-10-26-dependency-upgrade.md) e il [piano push](../superpowers/plans/2026-10-26-push-notifications.md). La documentazione di verifica e il registro di esecuzione indicano attività di aggiornamento già avviate: non considerarli entrambi integralmente da iniziare. Le nuove richieste non cambiano i loro requisiti né ne autorizzano l'esecuzione.

## Revisione grafica e possibile ammodernamento

Richiesta: rivedere la grafica dell'app e valutare un ammodernamento dell'interfaccia, con perimetro ancora da concordare.

Situazione osservata nei sorgenti: Angular/Ionic, due schede principali per menu e configurazione, menu presentati in card per giorno e mensa, colori personalizzati per mensa e tema turchese. Non è stata effettuata una verifica visiva dell'app in questa ricognizione.

Da definire: problemi dell'interfaccia attuale, profondità della revisione (grafica, navigazione o entrambe), schermate coinvolte e direzione visiva. Proposta da discutere: confrontare mockup prima di scegliere il design; coordinare le impostazioni delle notifiche con il progetto push. Nessun cambio di framework è stato richiesto.

## Monitoraggio delle pubblicazioni e possibile importazione Calendar

Richiesta: un job o meccanismo analogo rileva nuovi menu pubblicati e avvisa il proprietario; valutare anche la creazione autonoma degli eventi Calendar.

Situazione osservata: l'app legge due calendari Google tramite il backend. Il catalogo attribuisce l'inserimento dei dati a un genitore, usando il Comune di Pisa come fonte. Il comando dell'app per aggiungere il calendario apre il collegamento di condivisione; non importa documenti né crea gli eventi dei menu.

È un lavoro distinto dalle push quotidiane agli utenti: riguarda l'acquisizione a monte dei dati. L'eventuale riuso dello scheduler previsto dal piano push è da valutare, senza aumentare implicitamente frequenza, quote o durata del dispatch.

### Prima ricognizione di fattibilità

- L'utente ha confermato le fonti: [Refezione Pisa / Elior](https://www.refezionepisa.it/), in particolare le pagine [menu estivo con date](https://www.refezionepisa.it/menu-scolastico/menu-estivo-con-date) e [menu invernale con date](https://www.refezionepisa.it/menu-scolastico/menu-invernale-con-date); [Refezione scolastica del Comune](https://www.comune.pisa.it/Amministrazione/Documenti-e-dati/Modulistica/Refezione-scolastica), limitatamente alla sezione Menu.
- Nella lettura web del 26 ottobre, la pagina estiva Elior espone un allegato datato 21/09/2026-23/10/2026. La versione restituita della pagina invernale non espone allegati: questo non dimostra l'assenza di una pubblicazione sul sito live. Il PDF estivo Elior non è risultato scaricabile con lo strumento web; la sua struttura non è ancora verificata.
- Il testo del PDF comunale datato 05/10/2026-30/10/2026 è estraibile: cinque pagine, pranzi distinti per 3-6 anni, 12-36 mesi e 6-12 mesi, seguiti da spuntini/merende. Le settimane riportano intervalli di date. La prima lettura non costituisce una prova di estrazione automatica corretta delle celle. Va confermato il perimetro per il calendario esistente denominato 3-6 anni, senza importare implicitamente le altre fasce o le merende.
- Elior pubblica anche una [pagina variazioni menu](https://www.refezionepisa.it/variazioni-menu), con sostituzioni e inversioni di giornate. Includerla nel monitoraggio è una proposta, non una richiesta già approvata: monitorare soltanto i PDF stagionali potrebbe perdere queste correzioni.
- Rilevare nuovi allegati o modifiche e interpretarne il contenuto sono due problemi distinti. Proposta tecnica da discutere: estrarre i collegamenti pertinenti dalle sezioni concordate e confrontare anche l'impronta dei PDF, per rilevare sostituzioni mantenendo lo stesso URL. Non basarsi soltanto sulla data generale della pagina o sul nome del file. Un timeout o una pagina non interpretabile devono diventare errori di acquisizione, non nuovi menu o rimozioni confermate.
- Google Calendar supporta la [creazione di eventi via API](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert), con autorizzazione di scrittura. La lettura pubblica attuale non dimostra la disponibilità di credenziali o permessi per scrivere nei due calendari.
- La fattibilità completa richiede prove su documenti rappresentativi, associazione documento/mensa/date, rotazioni e festività, correzioni successive, gestione degli eventi esistenti e prevenzione dei duplicati.

### Approccio scelto: avviso e anteprima

L'utente ha scelto «avviso e anteprima». Il sistema rileva una pubblicazione nuova o aggiornata, prepara una proposta di importazione e avvisa il proprietario. La scrittura degli eventi Calendar richiede la sua conferma. Questa scelta non approva ancora un design completo né avvia l'implementazione.

Canale dell'avviso confermato il 27 ottobre: email al proprietario, con riepilogo della pubblicazione e link a una pagina web riservata per controllare l'anteprima e confermare l'importazione Calendar. L'utente ha confermato questa modalità e richiesto, se possibile, il PDF pubblicato come allegato all'email. Indirizzo destinatario, servizio di invio e autenticazione della pagina restano da definire. La scelta del canale non autorizza invii reali in questa fase.

Proposta del progettista per l'allegato: inviare il PDF originale acquisito, corrispondente alla versione usata per generare l'anteprima, con nome riconoscibile e link alla fonte. Verificare limiti del servizio email prima di fissare la dimensione massima; se l'allegato non può essere incluso, mantenere l'avviso con il link al documento e spiegare l'omissione. Non allegare un PDF ricostruito né scaricare silenziosamente una versione diversa al momento della conferma.

Alternative considerate: il solo avviso lascia la trascrizione manuale; l'importazione autonoma elimina la conferma ma richiede ulteriori prove di affidabilità. L'approccio scelto consente di verificare i dati proposti prima della pubblicazione. L'autonomia completa resta una possibile evoluzione, non il comportamento iniziale.

Proposta del progettista per l'anteprima nella pagina riservata: indicare calendario destinatario, periodo, piatti per data, documento di origine ed eventi da aggiungere o modificare, distinguendoli da quelli già coincidenti. Evidenziare i dati ambigui prima di consentirne l'importazione. Dettagli di correzione e conferma sono ancora da definire con l'utente.

Da decidere: frequenza, configurazione dell'invio email e limiti degli allegati, autenticazione della pagina riservata, associazione esplicita ai calendari destinatari, fasce/pasti da acquisire e inclusione delle variazioni.

## Passo successivo

Concordare frequenza e perimetro dei documenti, quindi autenticazione della pagina e configurazione dell'invio email. Concordare anche l'ordine di approfondimento delle due lavorazioni. Produrre design e piani esecutivi dopo averne definito le decisioni di prodotto. Nessun job, invio, evento Calendar, configurazione di account o modifica applicativa è stato eseguito da questa ricognizione.
