# Capacità Firestore push — stima iniziale P3

Stima per 2 scuole, 144 orari da dieci minuti al giorno e 2 offset: **576 consegne logiche al giorno**. Il recupero di 30 minuti può far osservare ogni slot fino a quattro volte: **2.304 chiamate** a `observeAndClaim`. Il numero di utenti iscritti non cambia queste operazioni. I contatori reali, inclusi retry SDK e query di pulizia, restano da misurare in P8 sull'emulatore e nel progetto scelto.

| Operazione | Letture/giorno | Scritture/giorno | Cancellazioni/giorno |
| --- | ---: | ---: | ---: |
| Controlli ripetuti MENU/EXHAUSTED: cursore + log | fino a 4.608 | fino a 2.304 aggiornamenti del cursore per osservazioni più recenti | 0 |
| Claim e completamento di 576 MENU | comprese sopra | 1.152 log; la scrittura del cursore nel claim è compresa nella riga sopra | 0 |
| Warning invece di MENU | comprese sopra | fino a 2 ulteriori aggiornamenti del cursore per warning | 0 |
| GAP con menu futuro | fino a 2.304 (solo cursore) | fino a 2.304 aggiornamenti per osservazioni più recenti | 0 |
| Cleanup ogni job, massimo 50 log per chiamata | almeno una lettura per query, più i log trovati; circa 144–720 al giorno in regime | 0 | circa 576 al giorno dopo i primi 7 giorni |
| Transazioni Firestore ripetute per contesa, esempio 2× | fino a 4.608 letture aggiuntive | gli aggiornamenti delle transazioni abortite non si applicano | 0 |
| Retry FCM sicuramente rifiutati, massimo 4 tentativi per tutte le consegne | letture aggiuntive per ogni nuova osservazione | fino a 4.608 scritture log più gli aggiornamenti del cursore per ogni osservazione; warning aggiunge scritture del cursore per gli esiti | 0 |

La stima ordinaria MENU è circa **4.752–5.328 letture**, fino a **3.456 scritture** e **576 cancellazioni** al giorno, prima dei retry e delle altre API. Il cursore registra l'istante di ogni osservazione più recente: una vecchia risposta Calendar per la stessa data non può riarmare un warning, e una chiamata ripetuta con lo stesso istante non riscrive il cursore. Il caso di rifiuti FCM generalizzati può superare l'obiettivo prudenziale del 25% delle scritture gratuite: sospendere l'attivazione e riesaminare carico e limiti se la misura P8 lo conferma. I log durano sette giorni, i cursori restano finché il canale esiste. Un log o cursore conserva solo identificatori tecnici, stato e tempi; dimensioni, indici ed egress richiedono misura.

Le [quote Firestore Standard pubblicate da Firebase](https://firebase.google.com/docs/firestore/quotas) sono 50.000 letture, 20.000 scritture e 20.000 cancellazioni al giorno, 1 GiB di dati e 10 GiB di egress mensile per l'unico database gratuito del progetto. Il progetto Firebase, piano Spark, consumi preesistenti e quote effettive vanno verificati prima dell'attivazione. TTL gestito, backup e PITR richiedono fatturazione e non fanno parte del piano.
