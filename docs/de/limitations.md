# Einschränkungen

Was Loglem nicht kann oder nicht verspricht.

## Plattformen

- Linux und macOS. Der Dienst ist systemd (Linux) oder launchd (macOS). Signierte Updates: nur Linux.
- Windows 11 Pro x64: Erfassung, Suche, Webseite, Sicherung und Podman-Container funktionieren mit `loglem serve`; alle 93 Bibliothekstests bestehen. Es gibt keinen Dienst (nutzen Sie `loglem serve`), kein Journal und keine signierten Updates. [Testergebnisse unter Windows (Englisch)](../performance.md#windows-11-pro-x64)
- Versionen werden bei jeder Änderung automatisch gebaut und sind experimentell. Das Windows-Installationsprogramm ist nicht signiert (SmartScreen kann warnen), und es gibt kein macOS-Paket: Bauen Sie es lokal.
- In einem Container liest Loglem nur die Logdateien, die Sie einbinden. Podman, Docker, Kubernetes und das Journal des Hosts brauchen Loglem auf dem Host.

## Was es liest

- UTF-8-Textzeilen bis 1 MiB. Andere Kodierungen werden nicht gelesen.
- Die Filter für Schweregrad, Statuscode und Pfad lesen den Text der Zeile. Sie kennen Caddy (JSON), Nginx und Apache (combined) und das Journal. Andere Formate findet man nur über den Text.
- Statistiken funktionieren mit Caddy-Logs als JSON und Nginx/Apache im Format combined.
- Reguläre Ausdrücke gibt es noch nicht.
- Die Ranglisten der Statistiken nutzen bis zu 256 Adressen und 256 Pfade pro Zusammenfassung. Wenn die Zähler voll sind, zeigt die Seite «Näherungsweise Rangliste». Anzahl der Anfragen und Statuscodes bleiben exakt.

## Was verloren gehen kann

- Podman, Docker und Kubernetes behalten Logs nur, solange der Container oder Pod existiert. Wird er entfernt, während Loglem aus ist, gehen diese Zeilen verloren. Loglem zeigt eine **Lücke** auf der Karte.
- Folgen Sie bei Kubernetes der Anwendung über das Label (`app=web`). Ein einzelner Pod verschwindet bei jedem Release.
- Ist Loglem aus, laufen Zeilen nicht ab und es wird nichts aufgeräumt. Siehe [stopping.md](stopping.md).
- Volle Platte: Dateien, die noch nicht archiviert sind, bleiben erhalten. Loglem kann keinen Platz schaffen.

## Datensicherheit

- Archive sind SQLite-Dateien auf einer lokalen Platte, nicht auf einer Netzfreigabe. Stoppen Sie Loglem, bevor Sie sie von Hand kopieren, oder nutzen Sie `loglem backup`.
- Eine Zeile in Loglem zu löschen, löscht sie nicht aus Sicherungen oder aus den Originaldateien.
- Loglem verschlüsselt keine Daten auf der Platte. Nutzen Sie eine verschlüsselte Platte und verschlüsselte Sicherungen.
- Die Verbindung zur Webseite ist nicht verschlüsselt. Nutzen Sie ein VPN oder einen Reverse-Proxy mit HTTPS.
- Loglem kann nicht wissen, ob ein Programm mit einer Datei fertig ist. Das Aufräumen wartet 24 Stunden und fasst die Datei in Benutzung nie an.
- Der Beweismodus zeigt, dass sich ein versiegelter Tag nicht geändert hat. Er beweist nicht, dass die Zeilen wahr waren. Siehe [privacy.md](privacy.md).

## Was getestet wurde

Getestet auf macOS mit Podman, journald (in einem Linux-Container), Caddy, Chrome und einer echten Zeitstempel-Autorität: Quellen über die Seite hinzufügen, Suche, Live-Ansicht, Anmeldung mit Passwort, Neustart ohne verlorene oder doppelte Zeilen, Ablauf, Caddy-Rotation, Reverse-Proxy, Sicherung und Wiederherstellung, Beweismodus, Löschen.

Getestet auf einem echten Linux (Linux Mint 22.3, systemd 255, glibc 2.39, x86_64): journald, Podman 4.9 (journald- und Datei-Treiber, neu erstellte und entfernte Container), logrotate (`create`, `delaycompress`, `dateext`, `copytruncate`), Caddy 2.11 mit eigener Rotation, der systemd-Dienst (Installation, Neustart nach `kill -9`, sauberer Neustart, `check`, Deinstallation), Sicherung, Prüfung und Wiederherstellung. Details und Zahlen: [performance.md](performance.md).

Getestet auf Windows 11 Pro x64 (Build 26300): Dateiquellen mit Rotation und `.gz`, Ordner, Podman-Container mit Nginx und Apache (über eine Weiterleitung zu Podman in WSL), Suche, Statistik, Live-Ansicht, die Webseite in Edge, Alarme, Sicherung und Wiederherstellung, Löschen auch aus den Originaldateien, Beenden mit Strg+C. Details, Zahlen und gefundene Probleme: [performance.md](../performance.md#windows-11-pro-x64).

Nie getestet auf: einem echten Kubernetes-Cluster, Docker, Nginx und Apache auf einem Host (nur in Podman-Containern getestet), ARM64, einem echten Neustart der Maschine und einem Update aus einer veröffentlichten Version.
