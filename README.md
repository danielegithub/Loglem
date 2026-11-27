# Loglem

[English](README.md) | [Italiano](README.it.md) | [Français](README.fr.md) | [Español](README.es.md) | [Português](README.pt.md) | [Deutsch](README.de.md)

**One place for your server's logs: where they are, how much space they take, and how long they are kept.**

Loglem reads your logs, copies them into a searchable archive, and deletes the copies when the time you chose has passed. You use a web page or a terminal menu. No configuration files.

> **Status: under development (beta).** It works and is tested on macOS. On Linux it was tested with journald, Podman, logrotate, Caddy and the systemd service. Releases are published automatically and are experimental. See [Limitations](docs/limitations.md).
>
> - **Before you use it.** Try it first on a test machine and make a backup.
> - **Deleting files.** Turning it on cannot be undone. Because Loglem is still being tested, try its features on a test machine, or think carefully before you turn deletion on.
> - **No warranty.** Free software under the MIT license, provided "as is", without warranty of any kind. You use it at your own risk: the authors are not responsible for data loss or damage.
> - **Not legal advice.** The tools for personal data help, but they do not make anyone compliant with the rules, and they are based on what is publicly available online. The choices remain with whoever uses Loglem.

## Contents

- [Why Loglem](#why-loglem)
- [What it reads](#what-it-reads)
- [Safe cleanup of original files](#safe-cleanup-of-original-files)
- [Quick start](#quick-start)
- [Install](#install)
- [Documentation](#documentation)
- [License](#license)

## Why Loglem

Logs pile up in many places. Nobody remembers where they are, how big they are, or when to delete them.

- **You see everything.** One list: every source, where it is, the size, the state.
- **You choose how long.** 28 days, 6 months, 2 years, per source. Old copies disappear by themselves.
- **You can search.** Text, dates, IP, path, status code. Also after the file was rotated or the container removed. New lines appear live.
- **It stays small.** One program of about 4 MB. About 5 MB of RAM (measured on Linux). The archive takes about a tenth of the space of the original logs. No database server, no account, no cloud. Your logs stay on your machine. [Measurements](docs/performance.md).
- **It is safe by default.** Original files are only read. Deleting them is optional and checked (see below).
- **It is simple.** A web page, a terminal menu that works over SSH, and commands for scripts.
- **It shows what went wrong.** A stopped source, a gap in the logs, a full disk: you see it, and `loglem check` tells your monitor.
- **It helps with personal data.** Mask IPs, erase or export one person's lines, see who looked at the logs. See [privacy](docs/privacy.md).

## What it reads

| Source | Notes |
|---|---|
| Folders and files of `.log` text | Also rotated files, also `.gz` (history is imported once, never duplicated). |
| Web servers, databases, mail, SSH, cron… | Recognized from their recipes in `src/recipes/`: Nginx, Apache, Caddy, Traefik, HAProxy, PostgreSQL, MySQL and more. Adding one is a single file. |
| Podman, Docker | A container, or by name through the journal. |
| Kubernetes | One pod, or all pods of an application. |
| Linux journal | All of it, or some services, programs or severities. |

## Safe cleanup of original files

Off by default. When you turn it on for a source, Loglem deletes a finished file only after this check:

1. It **copies** the file into its archive.
2. It **checks the copy against the original, byte by byte**. If a line is missing, expired or changed, it stops.
3. It waits until nobody has changed the file for **24 hours**.
4. Only then it deletes the original.

The file a program is still writing to is never touched. If any step fails, the original stays where it is. Works for rotated files of any program and for folders of finished files.

## Quick start

After [installing](#install):

```sh
loglem                                  # terminal menu
loglem discover                         # find logs in the configuration of known programs
loglem source add-folder --name web --path /srv/example/logs --days 28
loglem collect
loglem search --source web --text '/login' --from 2026-11-01
loglem web                              # collects and opens the web page (it prints the address)
```

To keep running after you close the terminal (Linux: systemd, macOS: launchd):

```sh
loglem service install --start
```

The terminal menu and the web page use Italian labels. More in [Using Loglem](docs/usage.md).

## Install

> **Beta software.** Loglem is provided "as is", without warranty of any kind. You use it at your own risk: the authors accept no responsibility for data loss or damage. Try it on a test machine and make a backup first.

Download the file for your system from the **Releases** tab. A new release is published automatically at every change, so the newest one is at the top.

| System | File |
|---|---|
| Windows 10/11, 64-bit | `Loglem-Setup-<version>-x64.exe` (classic installer) |
| Debian, Ubuntu and derivatives | `loglem_<version>_amd64.deb` or `loglem_<version>_arm64.deb` |
| Fedora, RHEL, Rocky, openSUSE and derivatives | `loglem-<version>-1.x86_64.rpm` or `loglem-<version>-1.aarch64.rpm` |
| Other Linux | `loglem-<version>-x86_64-unknown-linux-gnu.tar.gz` or `…-aarch64-unknown-linux-gnu.tar.gz` |
| macOS | No download: [build it on your Mac](#macos-build-it-on-your-mac) |

Linux packages need glibc 2.34 or later (Debian 12, Ubuntu 22.04, RHEL 9 or newer). Updates, timestamps and `loglem tail --server` use the system `curl` command.

**Debian, Ubuntu, Fedora, RHEL.**

```sh
sudo apt install ./loglem_<version>_amd64.deb       # Debian, Ubuntu
sudo dnf install ./loglem-<version>-1.x86_64.rpm    # Fedora, RHEL, Rocky
```

**Other Linux.** Extract the `.tar.gz`, then run `sh install.sh`. Everything lives in `~/Loglem`: the program and a `data/` folder. The installer does not start any service.

**Windows.** Run the setup and follow the wizard. It can add `loglem` to the `PATH` and creates Start menu entries. The installer is not signed with a paid certificate, so Windows SmartScreen may show "Windows protected your PC": choose **More info**, then **Run anyway**. The service command exists only on Linux and macOS; on Windows use `loglem serve`.

**Check the download (optional).** `SHA256SUMS` lists the checksum of every file. If the release has `SHA256SUMS.sig`, check it with the publisher's public key (`release-public.pem`), obtained through an independent channel:

```sh
sha256sum --check --ignore-missing SHA256SUMS
openssl pkeyutl -verify -pubin -inkey release-public.pem -rawin -in SHA256SUMS -sigfile SHA256SUMS.sig
```

### macOS: build it on your Mac

There is no ready-made macOS package. Apple lets a downloaded program run without warnings only if the developer signs and notarizes it with a paid Apple Developer account, and Loglem is a free project without one. A program you build yourself on your Mac is not blocked.

You need the Xcode command line tools, Rust and Git (about 10 minutes the first time):

```sh
xcode-select --install
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
git clone https://github.com/danielegithub/Loglem.git
cd Loglem
cargo build --release
sudo install -m 755 target/release/loglem /usr/local/bin/loglem
loglem self-check
```

Then run `loglem`. To keep it running after you close the terminal, use `loglem service install --start` (launchd). To update, run `git pull` and the last three commands again. To build it for other systems, see [CONTRIBUTING.md](CONTRIBUTING.md).

**In a container.** Build it with `podman build -t loglem -f Containerfile .` and run it with a folder of logs mounted. See [Using Loglem](docs/usage.md#11-in-a-container).

## Documentation

[English](docs/usage.md) | [Italiano](docs/it/usage.md) | [Français](docs/fr/usage.md) | [Español](docs/es/usage.md) | [Português](docs/pt/usage.md) | [Deutsch](docs/de/usage.md)

| Page | What is in it |
|---|---|
| [Using Loglem](docs/usage.md) | Short steps for everything |
| [Commands](docs/cli.md) | All commands |
| [Personal data and proof mode](docs/privacy.md) | GDPR tools, erase, export, audit, sealed days |
| [If Loglem stops](docs/stopping.md) | What you lose, and what Loglem does |
| [Limitations](docs/limitations.md) | What it does not do or promise |

## License

[MIT](LICENSE). The full disclaimer of warranty is in the LICENSE file.
