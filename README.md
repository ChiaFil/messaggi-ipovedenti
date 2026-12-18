# Messaggi accessibili

## Prova sul computer (Node.js 18 o superiore)
    npm install
    npm run utente -- "Maria Rossi"
    npm run utente -- "Luca Bianchi"
    npm start
Apri http://localhost:3000 in due browser diversi (o uno normale e uno in incognito) e inserisci i due codici.

## Pubblicazione su Azure App Service (non Static Web Apps: serve un server sempre in esecuzione)
1. Crea una Web App: Linux, runtime Node (versione LTS), una sola istanza.
2. In Impostazioni > Variabili di ambiente: DATA_DIR=/home/data, CONTATTO=mailto:tuo@indirizzo,
   SCM_DO_BUILD_DURING_DEPLOYMENT=true
3. Pubblica il contenuto dello zip (VS Code, estensione Azure App Service > Deploy to Web App,
   oppure: az webapp deploy --resource-group GRUPPO --name NOME --src-path messaggi-accessibili.zip --type zip)
4. Per creare gli utenti: portale Azure > la Web App > SSH, poi:
   cd /home/site/wwwroot && DATA_DIR=/home/data node aggiungi-utente.js "Maria Rossi"

## Uso sui telefoni
Serve HTTPS: dettatura, notifiche e installazione non funzionano su un semplice indirizzo di rete locale.
Pubblica su un server con disco persistente (la cartella `data/`, o quella indicata in DATA_DIR, contiene utenti,
messaggi e chiavi push: fanne il backup). Imposta CONTATTO=mailto:tuo@indirizzo (richiesto dal servizio push di Apple).
Esegui una sola istanza del server.

Installazione:
- iPhone (iOS 16.4 o successivo): apri in Safari > Condividi > Aggiungi alla schermata Home; apri dall'icona,
  inserisci il codice, tocca "Attiva notifiche".
- Android: apri in Chrome > menu > Installa app, poi "Attiva notifiche".

Perché la persona si accorga dei messaggi:
- iPhone: Impostazioni > Accessibilità > Audio e video > Flash LED per gli avvisi; controllare la vibrazione.
- Android: attivare le notifiche flash (se presenti) e la vibrazione per l'app.
- Valutare uno smartwatch al polso che ripeta le notifiche.

## Limiti di questo prototipo
- La dettatura nelle web app su iPhone è inaffidabile, soprattutto su versioni non recenti. Alternativa: microfono della tastiera.
- La vibrazione non si può comandare da una web app su iPhone.
- La voce dettata è elaborata dai servizi di Apple/Google.
- I messaggi sono salvati in chiaro sul server (nessuna cifratura end-to-end). Prima di usarlo con utenti reali
  serve una verifica privacy (GDPR, dati di persone con disabilità).
