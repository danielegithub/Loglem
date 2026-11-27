# Loglem

[English](README.md) | [Italiano](README.it.md) | [Français](README.fr.md) | [Español](README.es.md) | [Português](README.pt.md) | [Deutsch](README.de.md)

**Un unico posto per i log del tuo server: dove sono, quanto spazio occupano e per quanto tempo restano.**

Loglem legge i tuoi log, li copia in un archivio in cui si può cercare e cancella le copie quando passa il tempo che hai scelto. Usi una pagina web o un menu nel terminale. Niente file di configurazione.

> **Stato: in fase di sviluppo (beta).** Funziona ed è provato su macOS. Su Linux è stato provato con journald, Podman, logrotate, Caddy e il servizio systemd. Le versioni si pubblicano da sole e sono sperimentali. Vedi i [limiti](docs/it/limitations.md).
>
> - **Prima di usarlo.** Si consiglia di provarlo prima su una macchina di prova e di fare un backup.
> - **Cancellazione dei file.** Attivarla è irreversibile. Essendo ancora in fase di test, si consiglia di provarne le funzionalità su una macchina di prova, o di valutare bene prima di attivare la cancellazione.
> - **Nessuna garanzia.** È software libero con licenza MIT, fornito «così com'è», senza garanzie di alcun tipo. Chi lo usa lo fa a proprio rischio: gli autori non rispondono di perdite di dati o di danni.
> - **Non è consulenza legale.** Gli strumenti per i dati personali aiutano, ma non rendono nessuno conforme alle norme e nascono sulla base di quanto diffuso in rete. Le scelte restano comunque in carico a chi lo usa.

## Indice

- [Perché Loglem](#perché-loglem)
- [Cosa legge](#cosa-legge)
- [Pulizia sicura dei file originali](#pulizia-sicura-dei-file-originali)
- [Per iniziare](#per-iniziare)
- [Installazione](#installazione)
- [Documentazione](#documentazione)
- [Licenza](#licenza)

## Perché Loglem

I log si accumulano in tanti posti. Nessuno ricorda dove sono, quanto sono grandi o quando cancellarli.

- **Vedi tutto.** Un elenco: ogni sorgente, dove si trova, la dimensione, lo stato.
- **Scegli per quanto.** 28 giorni, 6 mesi, 2 anni, per sorgente. Le copie vecchie spariscono da sole.
- **Puoi cercare.** Testo, date, IP, percorso, codice di risposta. Anche dopo che il file è stato ruotato o il container tolto. Le righe nuove compaiono in diretta.
- **Resta piccolo.** Un programma di circa 4 MB. Circa 5 MB di RAM (misurati su Linux). L'archivio occupa circa un decimo dei log originali. Nessun server di database, nessun account, nessun cloud. I log restano sulla tua macchina. [Misure](docs/it/performance.md).
- **È sicuro di default.** I file originali vengono solo letti. Cancellarli è facoltativo e controllato (vedi sotto).
- **È semplice.** Una pagina web, un menu nel terminale che funziona via SSH e comandi per gli script.
- **Ti dice cosa è andato storto.** Una sorgente ferma, una lacuna nei log, un disco pieno: lo vedi, e `loglem check` lo dice al tuo monitor.
- **Aiuta con i dati personali.** Maschera gli IP, cancella o esporta le righe di una persona, guarda chi ha consultato i log. Vedi [privacy](docs/it/privacy.md).

## Cosa legge

| Sorgente | Note |
|---|---|
| Cartelle e file di testo `.log` | Anche i file ruotati, anche `.gz` (lo storico si importa una volta, mai duplicato). |
| Server web, database, posta, SSH, cron… | Riconosciuti dalle loro ricette in `src/recipes/`: Nginx, Apache, Caddy, Traefik, HAProxy, PostgreSQL, MySQL e altri. Aggiungerne uno è un solo file. |
| Podman, Docker | Un container, oppure per nome tramite il journal. |
| Kubernetes | Un pod, oppure tutti i pod di un'applicazione. |
| Journal di Linux | Tutto, oppure alcuni servizi, programmi o gravità. |

## Pulizia sicura dei file originali

Spenta di default. Quando la accendi per una sorgente, Loglem cancella un file finito solo dopo questo controllo:

1. **Copia** il file nel suo archivio.
2. **Confronta la copia con l'originale, byte per byte.** Se una riga manca, è scaduta o è cambiata, si ferma.
3. Aspetta che nessuno modifichi il file da **24 ore**.
4. Solo allora cancella l'originale.

Il file su cui un programma sta ancora scrivendo non viene mai toccato. Se un passo fallisce, l'originale resta dov'è. Vale per i file ruotati di qualsiasi programma e per le cartelle di file finiti.

## Per iniziare

Dopo l'[installazione](#installazione):

```sh
loglem                                  # menu nel terminale
loglem discover                         # cerca i log nella configurazione dei programmi conosciuti
loglem source add-folder --name web --path /srv/example/logs --days 28
loglem collect
loglem search --source web --text '/login' --from 2026-11-01
loglem web                              # legge e apre la pagina web (stampa l'indirizzo)
```

Per continuare dopo aver chiuso il terminale (Linux: systemd, macOS: launchd):

```sh
loglem service install --start
```

Il menu e la pagina web sono in italiano. Altro in [Usare Loglem](docs/it/usage.md).

## Installazione

> **Software in beta.** Loglem è fornito «così com'è», senza alcuna garanzia. Lo usi a tuo rischio: gli autori non si assumono alcuna responsabilità per perdite di dati o danni. Provalo prima su una macchina di prova e fai un backup.

Scarica il file per il tuo sistema dalla scheda **Releases**. A ogni modifica esce da sola una versione nuova, quindi la più recente è in cima.

| Sistema | File |
|---|---|
| Windows 10/11, 64 bit | `Loglem-Setup-<versione>-x64.exe` (installatore classico) |
| Debian, Ubuntu e derivate | `loglem_<versione>_amd64.deb` oppure `loglem_<versione>_arm64.deb` |
| Fedora, RHEL, Rocky, openSUSE e derivate | `loglem-<versione>-1.x86_64.rpm` oppure `loglem-<versione>-1.aarch64.rpm` |
| Altri Linux | `loglem-<versione>-x86_64-unknown-linux-gnu.tar.gz` oppure `…-aarch64-unknown-linux-gnu.tar.gz` |
| macOS | Nessun download: [compilalo sul tuo Mac](#macos-compilalo-sul-tuo-mac) |

I pacchetti Linux richiedono glibc 2.34 o successiva (Debian 12, Ubuntu 22.04, RHEL 9 o più recenti). Aggiornamenti, marche temporali e `loglem tail --server` usano il comando `curl` del sistema.

**Debian, Ubuntu, Fedora, RHEL.**

```sh
sudo apt install ./loglem_<versione>_amd64.deb       # Debian, Ubuntu
sudo dnf install ./loglem-<versione>-1.x86_64.rpm    # Fedora, RHEL, Rocky
```

**Altri Linux.** Estrai il `.tar.gz` e lancia `sh install.sh`. Tutto sta in `~/Loglem`: il programma e una cartella `data/`. L'installatore non avvia nessun servizio.

**Windows.** Avvia il setup e segui la procedura guidata. Può aggiungere `loglem` al `PATH` e crea le voci nel menu Start. L'installatore non è firmato con un certificato a pagamento, quindi Windows SmartScreen può mostrare «Il PC è stato protetto da Windows»: scegli **Ulteriori informazioni**, poi **Esegui comunque**. Il comando del servizio esiste solo su Linux e macOS; su Windows usa `loglem serve`.

**Controlla il file scaricato (facoltativo).** `SHA256SUMS` elenca l'impronta di ogni file. Se la versione ha `SHA256SUMS.sig`, controllalo con la chiave pubblica dell'editore (`release-public.pem`), ottenuta da un canale indipendente:

```sh
sha256sum --check --ignore-missing SHA256SUMS
openssl pkeyutl -verify -pubin -inkey release-public.pem -rawin -in SHA256SUMS -sigfile SHA256SUMS.sig
```

### macOS: compilalo sul tuo Mac

Non c'è un pacchetto già pronto per macOS. Apple fa partire senza avvisi un programma scaricato solo se lo sviluppatore lo firma e lo fa autenticare (notarizzazione) con un account Apple Developer a pagamento, e Loglem è un progetto libero che non ne ha uno. Un programma che compili tu sul tuo Mac non viene bloccato.

Ti servono gli strumenti da riga di comando di Xcode, Rust e Git (circa 10 minuti la prima volta):

```sh
xcode-select --install
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
git clone https://github.com/danielegithub/Loglem.git
cd Loglem
cargo build --release
sudo install -m 755 target/release/loglem /usr/local/bin/loglem
loglem self-check
```

Poi avvia `loglem`. Per tenerlo acceso anche dopo aver chiuso il terminale usa `loglem service install --start` (launchd). Per aggiornare esegui `git pull` e di nuovo gli ultimi tre comandi. Per compilarlo per altri sistemi vedi [CONTRIBUTING.md](CONTRIBUTING.md).

**In un container.** Costruiscilo con `podman build -t loglem -f Containerfile .` e avvialo montando una cartella di log. Vedi [Usare Loglem](docs/it/usage.md#11-in-un-container).

## Documentazione

[English](docs/usage.md) | [Italiano](docs/it/usage.md) | [Français](docs/fr/usage.md) | [Español](docs/es/usage.md) | [Português](docs/pt/usage.md) | [Deutsch](docs/de/usage.md)

| Pagina | Cosa c'è |
|---|---|
| [Usare Loglem](docs/it/usage.md) | Pochi passi per tutto |
| [Comandi](docs/it/cli.md) | Tutti i comandi |
| [Dati personali e modalità prova](docs/it/privacy.md) | Strumenti GDPR, cancellazione, esportazione, registro, giorni sigillati |
| [Se Loglem si ferma](docs/it/stopping.md) | Cosa perdi e cosa fa Loglem |
| [Limiti](docs/it/limitations.md) | Cosa non fa o non promette |

## Licenza

[MIT](LICENSE). Il testo completo dell'esclusione di garanzia è nel file LICENSE.
