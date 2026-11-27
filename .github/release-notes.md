> **Loglem is in beta.** It is provided "as is", without warranty of any kind (MIT license). You use it at your own risk: the authors accept no responsibility for data loss or damage. Try it on a test machine and make a backup first. Read the [limitations](https://github.com/danielegithub/Loglem/blob/main/docs/limitations.md) before use.

Every push to `main` builds a new release automatically. These releases are experimental.

## Download

| System | File |
|---|---|
| Windows 10/11, 64-bit (classic setup) | `Loglem-Setup-<version>-x64.exe` |
| Debian, Ubuntu and derivatives | `loglem_<version>_amd64.deb` or `loglem_<version>_arm64.deb` |
| Fedora, RHEL, Rocky, openSUSE and derivatives | `loglem-<version>-1.x86_64.rpm` or `loglem-<version>-1.aarch64.rpm` |
| Other Linux | `loglem-<version>-<target>.tar.gz`, then `sh install.sh` |
| macOS | No download: build it on your Mac (see the README, section Install). |

`winget-manifests-<version>.zip` holds the winget package files for this release (used to submit it to the winget catalog).

Linux packages need glibc 2.34 or later (Debian 12, Ubuntu 22.04, RHEL 9 or newer).

```sh
sudo apt install ./loglem_<version>_amd64.deb      # Debian, Ubuntu
sudo dnf install ./loglem-<version>-1.x86_64.rpm   # Fedora, RHEL
```

**Windows.** The installer is not signed with a paid certificate, so Windows SmartScreen may show "Windows protected your PC". Choose **More info**, then **Run anyway**. You can check the file against `SHA256SUMS` first (`certutil -hashfile Loglem-Setup-<version>-x64.exe SHA256`). The service (`loglem service`) exists only on Linux and macOS: on Windows use `loglem serve`.

`SHA256SUMS` lists the checksum of every file. When the project's signing key is configured, `SHA256SUMS.sig` and `manifest.sig` are signed with it.
