# Limiti

Cosa Loglem non fa, o non promette.

## Piattaforme

- Linux e macOS. Il servizio è systemd (Linux) o launchd (macOS). Aggiornamenti firmati: solo Linux.
- Windows 11 Pro x64: raccolta, ricerca, pagina web, backup e container Podman funzionano con `loglem serve`; tutti i 93 test di libreria passano. Non ci sono servizio (si usa `loglem serve`), journal e aggiornamenti firmati. [Prove su Windows](performance.md#windows-11-pro-x64)
- Le versioni vengono costruite da sole a ogni modifica e sono sperimentali. L'installatore di Windows non è firmato (SmartScreen può avvisarti) e non c'è un pacchetto per macOS: compilalo in locale.
- In un container Loglem legge solo i file di log che monti. Podman, Docker, Kubernetes e il journal dell'host richiedono Loglem sull'host.

## Cosa legge

- Righe di testo UTF-8 fino a 1 MiB. Le altre codifiche non si leggono.
- I filtri per gravità, codice e percorso leggono il testo della riga. Conoscono Caddy (JSON), Nginx e Apache (combined) e il journal. Gli altri formati si trovano solo cercando il testo.
- Le statistiche funzionano con i log di Caddy in JSON e di Nginx/Apache in formato combined.
- Non ci sono ancora le espressioni regolari.
- Le classifiche delle statistiche usano fino a 256 indirizzi e 256 percorsi per riepilogo. Quando i contatori si riempiono, la pagina mostra «Classifica approssimata». I conteggi delle richieste e dei codici restano esatti.

## Cosa si può perdere

- Podman, Docker e Kubernetes tengono i log solo finché esiste il container o il pod. Se viene tolto mentre Loglem è spento, quelle righe sono perse. Loglem mostra una **lacuna** sulla scheda.
- Per Kubernetes segui l'applicazione per etichetta (`app=web`). Un singolo pod sparisce a ogni rilascio.
- Se Loglem è spento, le righe non scadono e nulla viene ripulito. Vedi [stopping.md](stopping.md).
- Disco pieno: i file non ancora archiviati restano. Loglem non può liberare spazio.

## Sicurezza dei dati

- Gli archivi sono file SQLite su un disco locale, non su una cartella di rete. Ferma Loglem prima di copiarli a mano, oppure usa `loglem backup`.
- Cancellare una riga da Loglem non la cancella dai backup né dai file originali.
- Loglem non cifra i dati sul disco. Usa un disco cifrato e backup cifrati.
- Il collegamento alla pagina web non è cifrato. Usa una VPN o un reverse proxy con HTTPS.
- Loglem non può sapere se un programma ha finito con un file. La pulizia aspetta 24 ore e non tocca mai il file in uso.
- La modalità prova mostra che un giorno sigillato non è cambiato. Non prova che le righe fossero vere. Vedi [privacy.md](privacy.md).

## Cosa è stato provato

Provato su macOS con Podman, journald (in un container Linux), Caddy, Chrome e una vera autorità di marca temporale: aggiunta di sorgenti dalla pagina, ricerca, diretta, accesso con password, riavvio senza righe perse o duplicate, scadenza, rotazione di Caddy, reverse proxy, backup e ripristino, modalità prova, cancellazione.

Provato su un vero Linux (Linux Mint 22.3, systemd 255, glibc 2.39, x86_64): journald, Podman 4.9 (driver journald e a file, container ricreati e rimossi), logrotate (`create`, `delaycompress`, `dateext`, `copytruncate`), Caddy 2.11 con la sua rotazione, il servizio systemd (installazione, riavvio dopo `kill -9`, riavvio pulito, `check`, disinstallazione), backup, verifica e ripristino. Dettagli e numeri: [performance.md](performance.md).

Provato su Windows 11 Pro x64 (build 26300): sorgenti da file con rotazione e `.gz`, cartelle, container Podman con Nginx e Apache (tramite un inoltro verso Podman in WSL), ricerca, statistiche, diretta, pagina web in Edge, allarmi, backup e ripristino, cancellazione anche dai file originali, arresto con Ctrl+C. Dettagli, numeri e problemi trovati: [performance.md](performance.md#windows-11-pro-x64).

Mai provato su: Kubernetes vero, Docker, Nginx e Apache installati su un host (provati solo in container Podman), ARM64, riavvio vero della macchina, aggiornamento da una versione pubblicata.
