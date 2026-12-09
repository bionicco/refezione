# Push ogni mezz’ora

L’app offre `:00` e `:30`. Al primo avvio Android con un orario precedente, propone la mezz’ora più vicina e salva solo dopo conferma. «Non ora» conserva la preferenza e gli avvisi locali. Nelle impostazioni l’utente può vedere l’orario precedente e scegliere un nuovo orario. Da `23:50` la proposta è `00:00`, con indicazione della mezzanotte. L’impostazione «Giorno stesso» o «Giorno successivo» resta quella scelta dall’utente.

- [x] Frontend. Scelta unica dell’orario a `:00` o `:30`. Verificati arrotondamento, mezzanotte, rinvio, conferma e modifica concorrente. Le nuove attivazioni push richiedono un orario allineato e il parsing dei topic e payload precedenti è ancora supportato.
- [x] Backend. Cadenza di 30 minuti nel dispatch e nella simulazione. La finestra di recupero resta di 30 minuti. Un ritardo al tick successivo può portare lo slot precedente fuori finestra. Verificati mezzanotte, ora legale e ritardo del job.
- [x] Verifiche locali. Suite frontend e backend, lint, test Firestore, build Android `push-test` e revisione dei due rami.
- [ ] Verifica live. Misurare piani, consumi, costi, durata e margine. Verificare che tutti i tester già in modalità push abbiano aggiornato e sincronizzato l’orario. Quindi impostare `0,30 * * * *` sul job di test. Commit soggetti a conferma esplicita. [Runbook](../../operations/push-runbook.md)
