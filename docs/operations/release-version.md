# Versione di rilascio

[`release.json`](../../release.json) definisce la versione pubblica e il numero progressivo di build. Il web mostra la versione da quel file. Su Android e iOS l’app mostra la versione installata restituita da Capacitor. Gradle legge direttamente `release.json`. Il comando di preparazione aggiorna anche i metadati npm e le configurazioni Xcode Debug e Release.

## Preparare una nuova release

Verifica nelle console di distribuzione la versione e il numero di build più alti già utilizzati, compresi i canali di test e le build già caricate. Scegli una versione `x.y.z` maggiore della precedente. Il progressivo deve superare quello locale e quello già utilizzato negli store interessati.

Con Node.js 24, esegui uno dei due comandi.

```sh
npm run release:prepare -- 1.2.5
npm run release:prepare -- 1.2.5 15
```

Il primo incrementa il progressivo locale di uno. Usa il secondo se devi superare un progressivo già utilizzato negli store, sostituendo `15` con il numero appropriato. Rivedi le modifiche a `release.json`, `package.json`, `package-lock.json` e `ios/App/App.xcodeproj/project.pbxproj`.

Se hai già caricato la build 10 e vuoi sostituirla nei test mantenendo la versione pubblica 1.2.4, specifica un progressivo esplicito maggiore di quelli già usati. Se 11 è disponibile, esegui `npm run release:prepare -- 1.2.4 11`.

## Compilare o ripetere una build

Per compilare la release corrente, anche dopo un tentativo fallito, riusa la versione già preparata.

```sh
npm run version:check
npm run build -- --configuration=production
npx cap sync android
npx cap open android
```

Per iOS esegui `npx cap sync ios` e `npx cap open ios` su macOS dopo il build web. Con Bash puoi avviare lo stesso flusso con `bash run.sh android production`, `bash run.sh ios production` oppure `bash run.sh mobile production` per sincronizzare entrambe le piattaforme. Usa `development` per la configurazione di sviluppo e `bash run.sh serve development` per avviare il server locale sulla porta 8112. È possibile preparare e compilare insieme passando la versione e, facoltativamente, il progressivo, ad esempio `bash run.sh android production 1.2.5 15`.

`npm run build`, `ionic build` e `cap sync` verificano l’allineamento dei metadati prima di procedere. Se i metadati derivati sono fuori allineamento e `release.json` contiene la versione prevista, esegui `npm run version:sync`. Le build native Release confrontano anche la copia di `release.json` inclusa negli asset con il file alla radice. Dopo ogni cambio di versione o progressivo, ricompila il web e ripeti `cap sync` per la piattaforma interessata.

Verifica i metadati effettivi dell’AAB o dell’archivio iOS prima di caricarlo. Per distribuire da Xcode Organizer, disattiva **Manage Version and Build Number** per mantenere il progressivo dell’archivio durante l’upload. [Documentazione Apple](https://developer.apple.com/documentation/xcode/preparing-your-app-for-distribution)
