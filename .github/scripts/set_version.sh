#!/bin/sh
# Scrive la versione della release in Cargo.toml e Cargo.lock (solo nella copia di lavoro del
# runner: nel repository non si committa nulla). Uso: set_version.sh 0.1.7
set -eu
version=$1
case "$version" in *[!0-9.]* | '' | .* | *. | *..*) echo "Versione non valida: $version" >&2; exit 1 ;; esac
sed -i.bak '0,/^version = ".*"/s//version = "'"$version"'"/' Cargo.toml
awk -v v="$version" '
    /^name = "loglem"$/ { found = 1 }
    found && /^version = / { print "version = \"" v "\""; found = 0; next }
    { print }
' Cargo.lock > Cargo.lock.new
mv Cargo.lock.new Cargo.lock
rm -f Cargo.toml.bak
grep -m1 '^version' Cargo.toml
