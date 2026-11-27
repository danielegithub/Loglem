#!/bin/sh
# Genera i tre file del pacchetto winget per una release.
# Uso: winget.sh VERSIONE SHA256_DEL_SETUP REPOSITORY_GITHUB CARTELLA_USCITA
set -eu
version=$1 sha256=$2 repository=$3 out=$4
owner=${repository%%/*}
id="$owner.Loglem"
url="https://github.com/$repository"
mkdir -p "$out"

cat > "$out/$id.yaml" <<YAML
# yaml-language-server: \$schema=https://aka.ms/winget-manifest.version.1.6.0.schema.json
PackageIdentifier: $id
PackageVersion: $version
DefaultLocale: en-US
ManifestType: version
ManifestVersion: 1.6.0
YAML

cat > "$out/$id.installer.yaml" <<YAML
# yaml-language-server: \$schema=https://aka.ms/winget-manifest.installer.1.6.0.schema.json
PackageIdentifier: $id
PackageVersion: $version
InstallerType: inno
Scope: machine
InstallModes:
  - interactive
  - silent
  - silentWithProgress
UpgradeBehavior: install
Installers:
  - Architecture: x64
    InstallerUrl: $url/releases/download/v$version/Loglem-Setup-$version-x64.exe
    InstallerSha256: $sha256
ManifestType: installer
ManifestVersion: 1.6.0
YAML

cat > "$out/$id.locale.en-US.yaml" <<YAML
# yaml-language-server: \$schema=https://aka.ms/winget-manifest.defaultLocale.1.6.0.schema.json
PackageIdentifier: $id
PackageVersion: $version
PackageLocale: en-US
Publisher: $owner
PublisherUrl: https://github.com/$owner
PackageName: Loglem
PackageUrl: $url
License: MIT
LicenseUrl: $url/blob/main/LICENSE
ShortDescription: Log collector with a searchable archive and a web page.
Description: Loglem reads your logs, copies them into a searchable SQLite archive and deletes the copies when the retention time you chose has passed. Beta software, provided "as is" without warranty of any kind.
Moniker: loglem
Tags:
  - logs
  - log-management
  - sqlite
  - search
ReleaseNotesUrl: $url/releases/tag/v$version
ManifestType: defaultLocale
ManifestVersion: 1.6.0
YAML
echo "Manifest winget per $id $version in $out"
