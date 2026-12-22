# Fai una segnalazione

L’app invia il modulo a `POST /api/canteen-reports`. Il backend ricava il destinatario da `reference.email` nel catalogo delle mense e attende che il server SMTP accetti il messaggio. Il corpo dell’email riporta la mensa, la data e il piatto se disponibili, il messaggio e la firma facoltativa.

## Tophost su Vercel

1. Nel pannello Tophost apri **Gestione email** e recupera l’indirizzo della casella mittente e il relativo nome utente SMTP. Il nome utente può differire dall’indirizzo. La configurazione standard è `mail.tophost.it` sulla porta `587`, con autenticazione. Il backend richiede STARTTLS e verifica il certificato del server. [Impostazioni SMTP Tophost](https://www.tophost.it/assistenza/supporto/posta-elettronica/come-configuro-la-posta-in-uscita-nel-mio-client-email/) · [SMTP su Vercel](https://vercel.com/kb/guide/sending-emails-from-an-application-on-vercel)
2. Nel progetto `refezione-be` apri **Settings → Environment Variables**. Per ciascuna variabile seleziona **Production**, **Preview** per tutti i branch e **Development** nella stessa configurazione, se la policy del team consente segreti condivisi. Includi gli eventuali ambienti personalizzati interessati. [Impostazioni del progetto](https://vercel.com/bioniccos-projects/refezione-be/settings/environment-variables) · [Segreti Vercel](https://vercel.com/docs/environment-variables/sensitive-environment-variables)

   | Variabile | Valore |
   | --- | --- |
   | `REPORT_SMTP_USER` | Nome utente della casella indicato da Tophost |
   | `REPORT_SMTP_PASSWORD` | Password della casella, di tipo **Secret** |
   | `REPORT_FROM_EMAIL` | Indirizzo della casella, per esempio `segnalazioni@dominio.example` |
   | `REPORT_SMTP_HOST` | Obbligatoria. Per Tophost, `mail.tophost.it` |
   | `REPORT_SMTP_PORT` | Obbligatoria. Per Tophost, `587` |

3. Prima di attivare l’invio in un ambiente pubblico, configura in **Firewall → Rules** un limite per il percorso esatto `/api/canteen-reports` e il metodo **POST**. Soglia iniziale proposta di 3 richieste ogni 60 secondi per IP, con risposta 429. Verifica la disponibilità della regola sul piano attivo e l’applicazione su tutti gli ambienti esposti. Per provare la regola usa richieste JSON vuote, rifiutate prima del contatto con Tophost. I contatori sono per regione e IP. [Vercel WAF Rate Limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)
4. Distribuisci un nuovo deployment dopo la configurazione. Le build dell’app usano l’API pubblica. Per collaudare un backend Preview, indirizza esplicitamente la richiesta al suo deployment. Gli invii Preview raggiungono il curatore effettivo, quindi concorda eventuali prove.

## Prove locali con Angular

Aggiungi queste righe a `refezione-be/.env.local`, già escluso da Git. Conserva le eventuali variabili esistenti. Racchiudi la password tra virgolette se contiene `#` o spazi iniziali o finali. Anteponi una barra inversa a ogni `$` della password perché Next.js interpreta il dollaro come riferimento a una variabile. [Variabili locali Next.js](https://nextjs.org/docs/app/guides/environment-variables)

```dotenv
REPORT_SMTP_HOST=mail.tophost.it
REPORT_SMTP_PORT=587
REPORT_SMTP_USER=
REPORT_SMTP_PASSWORD=
REPORT_FROM_EMAIL=
REPORT_SMTP_TEST_TO=
```

In `REPORT_SMTP_TEST_TO` puoi indicare una casella sotto il tuo controllo. Il backend in modalità sviluppo invia le prove a quell’indirizzo. Se il campo è vuoto, anche in locale il destinatario è il curatore.

Dal repository backend avvia Next.js sulla porta usata dal proxy.

```powershell
npm.cmd run dev -- --hostname 127.0.0.1 --port 3000
```

In un secondo terminale, dal repository Angular, avvia il profilo locale.

```powershell
npx.cmd ng serve --configuration=reports-local
```

Il proxy Angular inoltra solo le segnalazioni al backend locale. I menu continuano a usare l’API pubblica. Per controllare una prova reale, verifica il messaggio nella casella di destinazione dopo la conferma nell’app. [Proxy di sviluppo Angular](https://angular.dev/tools/cli/serve)

Il backend evita di ripetere una richiesta identica già in corso o accettata di recente dalla stessa istanza. Se la connessione cade dopo l’accettazione da parte del server SMTP, un nuovo tentativo può produrre una seconda email.

## Consumi, quote e costi

**22 dicembre 2026 — NON VERIFICATA sui servizi reali.** La connessione STARTTLS a `mail.tophost.it:587` dalla macchina di sviluppo ha risposto `250` a un comando `NOOP` senza autenticazione. Restano da verificare autenticazione, consegna, accesso SMTP da Vercel, piano attivo, consumi di base, picchi e margine residuo.

| Servizio | Carico stimato e riferimento | Dove misurare |
| --- | --- | --- |
| Vercel | Con 10 segnalazioni/giorno, un retry manuale per ciascuna e un preflight per ogni tentativo, fino a 40 richieste/giorno e 1.240 in 31 giorni. Hobby include 1 milione di invocazioni, 4 ore CPU, 360 GB-ora di memoria, 100 GB di Fast Data Transfer e 10 GB di Fast Origin Transfer. [Piano Hobby](https://vercel.com/docs/plans/hobby) | **Team → Usage** per invocazioni totali, CPU, memoria, traffico e build. **Runtime Logs** per durata e 5xx. **Firewall** per 429. |
| Tophost | Nello stesso scenario fino a 20 tentativi di invio/giorno e 620 in 31 giorni, incluse le ripetizioni manuali. Tophost pubblica 500 email/ora e 1.000/giorno cumulativi per dominio, con massimo 20 destinatari contemporaneamente. Il modulo usa un destinatario per messaggio. Se i 20 tentativi si concentrano in un’ora, il margine teorico per questa sola funzionalità è 480 email in quell’ora e 980 nel giorno, da ridurre dei consumi esistenti. [Limiti invio Tophost](https://www.tophost.it/assistenza/supporto/posta-elettronica/ci-sono-limitazioni-per-quanto-riguarda-linvio-di-email-posso-inviare-newsletters/) | Verificare piano attivo e contatori della posta nel pannello Tophost, nei log disponibili o con l’assistenza. Sommare gli invii da locale, Preview e produzione a quelli di tutte le altre caselle sullo stesso dominio. |
| Google Calendar, Firestore, FCM e cron-job.org | Incremento previsto pari a zero. Il flusso usa il catalogo server e una sessione SMTP per tentativo valido, senza retry automatici. | I carichi esistenti sono documentati nel [passaggio di consegne push](2026-12-03-push-release-handoff.md). |
