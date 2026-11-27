#!/bin/sh
# Costruisce il pacchetto .deb e il pacchetto .rpm da un eseguibile già compilato.
# Uso: package.sh VERSIONE ARCH_DEB ARCH_RPM ESEGUIBILE CARTELLA_USCITA REPOSITORY_GITHUB
#   esempio: package.sh 0.1.7 amd64 x86_64 ./loglem out danielegithub/Loglem
set -eu
version=$1 deb_arch=$2 rpm_arch=$3 binary=$4 out=$5 repository=$6
owner=${repository%%/*}
url="https://github.com/$repository"
summary="Log collector with a searchable archive and a web page"
notice='Beta software, provided "as is" without warranty of any kind (MIT license). Use it at your own risk: the authors accept no responsibility for data loss or damage. Try it on a test machine and make a backup first.'
mkdir -p "$out"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# ---- .deb
root="$work/deb"
install -d "$root/DEBIAN" "$root/usr/bin" "$root/usr/share/doc/loglem"
install -m 755 "$binary" "$root/usr/bin/loglem"
install -m 644 README.md "$root/usr/share/doc/loglem/README.md"
install -m 644 LICENSE "$root/usr/share/doc/loglem/copyright"
cat > "$root/DEBIAN/control" <<CONTROL
Package: loglem
Version: $version
Section: admin
Priority: optional
Architecture: $deb_arch
Maintainer: $owner <$owner@users.noreply.github.com>
Depends: libc6 (>= 2.34)
Homepage: $url
Description: $summary
 Loglem reads your logs, copies them into a searchable SQLite archive and deletes the
 copies when the retention time you chose has passed. It has a web page, a terminal
 menu and commands for scripts.
 .
 $notice
CONTROL
dpkg-deb --root-owner-group --build "$root" "$out/loglem_${version}_${deb_arch}.deb"

# ---- .rpm
top="$work/rpm"
install -d "$top/SOURCES" "$top/SPECS" "$top/BUILD" "$top/RPMS" "$top/SRPMS"
install -m 755 "$binary" "$top/SOURCES/loglem"
cp README.md LICENSE "$top/SOURCES/"
cat > "$top/SPECS/loglem.spec" <<SPEC
%global debug_package %{nil}
%global __os_install_post %{nil}
%define _build_id_links none
Name: loglem
Version: $version
Release: 1
Summary: $summary
License: MIT
URL: $url
AutoReqProv: no
Requires: glibc >= 2.34

%description
Loglem reads your logs, copies them into a searchable SQLite archive and deletes the
copies when the retention time you chose has passed. It has a web page, a terminal
menu and commands for scripts.

$notice

%install
install -D -m 755 %{_sourcedir}/loglem %{buildroot}/usr/bin/loglem
install -D -m 644 %{_sourcedir}/README.md %{buildroot}/usr/share/doc/loglem/README.md
install -D -m 644 %{_sourcedir}/LICENSE %{buildroot}/usr/share/licenses/loglem/LICENSE

%files
/usr/bin/loglem
%doc /usr/share/doc/loglem/README.md
%license /usr/share/licenses/loglem/LICENSE
SPEC
rpmbuild -bb --target "$rpm_arch" --define "_topdir $top" "$top/SPECS/loglem.spec" >/dev/null
cp "$top"/RPMS/*/loglem-"$version"-1."$rpm_arch".rpm "$out/"
ls -l "$out"
