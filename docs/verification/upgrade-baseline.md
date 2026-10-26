# Baseline riproducibile per l'upgrade

Rilevazione: 26 ottobre 2026. Questa è la fotografia **prima** dell'upgrade; build e lint superati non dimostrano ancora compatibilità Android, persistenza dei dati o consegna delle notifiche.

## Revisioni e stato iniziale

| Repository | Branch e HEAD iniziale | Stato iniziale |
| --- | --- | --- |
| FE `C:/Projects/bionicco/refezione` | `master`, `bcb5aa9e95da8d3ad3697e7f4d2c98ea97361278` | `master` avanti di 4 commit rispetto a `origin/master`; `.vscode/extensions.json` modificato prima dei controlli, lasciato intatto. Un solo worktree su `master`. |
| BE `C:/Projects/bionicco/refezione-be` | `main`, `3d53f794d0b0e02d5402362fdd061b49eebe769a` | Pulito, allineato a `origin/main`. Un solo worktree su `main`. |

Comandi: `git status --short --branch`, `git log -1 --format='%H %s'`, `git worktree list --porcelain` in FE; in BE gli stessi comandi con `git -c safe.directory=C:/Projects/bionicco/refezione-be -C C:/Projects/bionicco/refezione-be`. Non è stato usato `stash` o `reset`.

## Runtime e matrice per i passaggi

Il PATH globale espone Node `24.18.0` e npm `11.16.0`. L'NVM locale conteneva Node `16.13.2`, `20.18.3`, `22.15.0`, `24.14.0`, `24.18.0`, ma nessun Node 18.20.x o 20.19.x. Per la baseline è stato scaricato l'archivio ufficiale [Node 18.20.8](https://nodejs.org/en/download/archive/v18.20.8) ed estratto in `.superpowers/sdd/2026-10-26-dependency-upgrade/runtime/` (ignorata da Git), senza commutare l'NVM globale: `node --version` = `v18.20.8`, `npm.cmd --version` = `10.8.2` con quel percorso anteposto al PATH del processo. Anche il BE Next 13 usa questo runtime; i [requisiti ufficiali di Next 13](https://nextjs.org/docs/13/getting-started/installation) indicano Node 16.14 o successivo.

| Passaggio FE | Runtime locale da usare | Evidenza |
| --- | --- | --- |
| Angular 16 attuale | Node 18.20.8 | La [matrice Angular](https://angular.dev/reference/versions) ammette Node 18.10+ per Angular 16. |
| Angular 17–19 | Node 18.20.8, solo per migrazione locale | La stessa matrice ammette questa versione per tutte e tre le major. Node 18 è EOL e non è il runtime finale. |
| Angular 20–21 | Node 24.18.0 | La matrice ammette Node 24; l'NVM locale ha anche 20.18.3, che è inferiore al minimo 20.19 di Angular 20/21. [Capacitor 8](https://capacitorjs.com/docs/updating/8-0) richiede Node 22+. |

Prima di **ogni** passaggio, ricontrollare la [matrice Angular ufficiale](https://angular.dev/reference/versions) per la minor scelta e il relativo intervallo TypeScript/RxJS. Gli intermedi EOL rimangono strumenti temporanei. L'attuale `package.json` FE dichiara Angular 16, Ionic Angular 8.4, Capacitor 5.5 e TypeScript 5.0.2; il lockfile FE è v2, quello BE è v3.

Chrome `155.0.8059.86` è installato in `C:/Program Files/Google/Chrome/Application/chrome.exe`. `java`, `adb`, `emulator` e `sdkmanager` non sono sul PATH, né sono stati trovati Android Studio/JBR o SDK nelle posizioni locali convenzionali verificate. Non risultano variabili `JAVA_HOME` o `ANDROID_*` definite. Non è stata possibile un'enumerazione ADB dei dispositivi: la disponibilità di un dispositivo di prova resta da accertare. Sono stati letti solo i **nomi** delle variabili d'ambiente rilevanti; nessun valore di credenziali o file di firma è stato letto.

## Installazione e controlli automatici

Per ogni comando `npm.cmd` è stato anteposto al PATH del solo processo il runtime Node 18.20.8 sopra indicato. Sono stati usati i lockfile originali, senza `npm install`, `npm audit fix` o aggiornamenti di manifest/lockfile. I log completi sono nella directory ignorata `.superpowers/sdd/2026-10-26-dependency-upgrade/`.

| Repository | Comando | Exit | Risultato |
| --- | --- | ---: | --- |
| FE | `npm.cmd ci` | 0 del wrapper, non attendibile | npm ha scritto `Exit handler never called!` e non ha potuto scrivere il log nella cache utente; mancavano `node_modules/@angular/core` e `.bin/ng.cmd`. L'installazione era incompleta nonostante l'exit del wrapper. |
| FE | `npm.cmd ci` con `npm_config_cache` impostato alla cache ignorata del task | 0 | Installazione completata. npm ha riportato 106 advisory (11 low, 29 moderate, 60 high, 6 critical), senza applicare fix. |
| FE | `npm.cmd run build -- --configuration production` | 0 | Bundle di produzione generato; warning non bloccante CommonJS per `@ionic/storage`/`localforage`. |
| FE | `npm.cmd run lint` | 0 | `All files pass linting.` |
| FE | `npm.cmd test -- --watch=false --browsers=ChromeHeadless` | 1 | Karma ha compilato il bundle, ma ChromeHeadless si è arrestato due volte prima di eseguire test (`GPU process isn't usable`, errore di accesso alla cache temporanea). `rg --files src -g '*.spec.ts'` non trova spec funzionali (exit 1). Il test è **non eseguito**, e zero spec non equivale a copertura. |
| BE | `npm.cmd ci` | 0 | 279 pacchetti installati; npm ha riportato 14 advisory (3 moderate, 10 high, 1 critical), senza fix. |
| BE | `npm.cmd run build` | 0 | Build Next 13 completa, inclusa la route server `/api/refezione`. |
| BE | `npm.cmd run lint` | 0 | Nessun warning o errore ESLint. |

L'errore iniziale npm FE riguarda l'ambiente/cache, non un test applicativo fallito. Il fallimento di ChromeHeadless è un gate dell'ambiente di test, non evidenza di un'asserzione applicativa fallita. Gli advisory npm e il warning CommonJS sono evidenza della baseline, non sono stati affrontati in U1.

## Stato Android e prova di aggiornamento

Il progetto Android attuale dichiara `applicationId`/namespace `it.bionicco.refezione`, `versionCode 7`, `versionName 1.2.1`, min SDK 22, compile/target SDK 34 (`android/app/build.gradle`, `android/variables.gradle`). Il `package.json` web ha versione `1.1.1`: il numero Android prevale per l'aggiornamento APK. La destinazione approvata è min API 24 e compile/target 36; questi valori **non** sono ancora applicati. Non è stata trovata nel Gradle tracciato una configurazione di firma release o un file APK/AAB locale nel progetto; la disponibilità della chiave QA e della firma di distribuzione resta da confermare.

La prova controllata richiede due APK **prima** e **dopo** l'upgrade con lo stesso `applicationId` e la stessa firma dell'app installata, con `versionCode` nuovo maggiore di 7. Se si passa da Google Play con Play App Signing, la chiave di upload non dimostra la continuità della firma distribuita: va confrontato il certificato dell'app effettivamente installata. Non si costruiscono APK fittizi o si usa una chiave differente per dichiarare superata la prova.

Su un dispositivo QA Android, installare la build vecchia e registrare con dati anonimi due scuole selezionate, i loro nomi/colori, notifiche globali e per scuola, giorno/orario, menu visibile e notifiche pendenti. Usare dati già disponibili in un ambiente di test autorizzato, senza alterare calendari di produzione. Chiudere normalmente l'app, aggiornare con la build nuova **senza aprirla**, disinstallarla o usare `adb force-stop`; verificare stato e consegna delle notifiche preesistenti. Poi aprire l'app e confrontare menu, scuole e preferenze. Ripetere con notifiche globali disattivate e una scuola disattivata. Annotare API Android, versione app, ora e fuso, condizioni batteria/permessi e risultati anonimi. Le chiavi persistenti da preservare sono `myCanteens` e `settings` (`src/app/services/settings.service.ts`); il comportamento reale non è stato osservato in U1.

**Gate aperti:** Java/Android SDK e ADB, dispositivo QA, firma compatibile vecchia/nuova e possibile distinzione Play App Signing, due build Android installabili, fixture anonime con menu reali di test, verifica su dispositivo di persistenza e notifiche anche prima della prima apertura dopo update. Questi gate impediscono di dichiarare accettazione nativa, ma non bloccano i task indipendenti di upgrade software. Non sono state eseguite migrazioni, installazioni su device, deploy o modifiche a dati di produzione.
