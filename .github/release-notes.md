> **Loglem is in beta.** It is provided "as is", without warranty of any kind (MIT license). You use it at your own risk: the authors accept no responsibility for data loss or damage. Try it on a test machine and make a backup first. Read the [limitations](https://github.com/danielegithub/Loglem/blob/main/docs/limitations.md) before use.

Every push to `main` builds a new Linux release automatically. These releases are experimental.

## Download

| System | File |
|---|---|
| Debian, Ubuntu and derivatives | `loglem_<version>_amd64.deb` or `loglem_<version>_arm64.deb` |
| Fedora, RHEL, Rocky, openSUSE and derivatives | `loglem-<version>-1.x86_64.rpm` or `loglem-<version>-1.aarch64.rpm` |
| Other Linux | `loglem-<version>-<target>.tar.gz`, then `sh install.sh` |
| macOS | No download: build it on your Mac (see the README, section Install). |


Linux packages need glibc 2.34 or later (Debian 12, Ubuntu 22.04, RHEL 9 or newer).

```sh
sudo apt install ./loglem_<version>_amd64.deb      # Debian, Ubuntu
sudo dnf install ./loglem-<version>-1.x86_64.rpm   # Fedora, RHEL
```


`SHA256SUMS` lists the checksum of every file. When the project's signing key is configured, `SHA256SUMS.sig` and `manifest.sig` are signed with it.
