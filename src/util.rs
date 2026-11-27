use anyhow::{bail, Context, Result};
use fs2::FileExt;
use sha2::{Digest, Sha256};
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
};

pub fn safe_text(text: &str) -> String {
    text.chars()
        .flat_map(|c| {
            if c.is_control() {
                c.escape_default().collect::<Vec<_>>()
            } else {
                vec![c]
            }
        })
        .collect()
}

pub fn private_dir(path: &Path) -> Result<()> {
    if path.exists() {
        if !fs::symlink_metadata(path)?.is_dir() {
            bail!("{} is not a directory", path.display());
        }
    } else {
        fs::create_dir_all(path)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(path, fs::Permissions::from_mode(0o700))?;
        }
    }
    Ok(())
}

pub fn private_file(path: &Path) -> Result<File> {
    let mut opts = OpenOptions::new();
    opts.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    Ok(opts.open(path)?)
}

pub fn sync_dir(path: &Path) -> Result<()> {
    #[cfg(unix)]
    File::open(path)?.sync_all()?;
    #[cfg(not(unix))]
    let _ = path;
    Ok(())
}

/// Same-directory replacement: the old configuration remains valid after a failed write.
pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<()> {
    let parent = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    private_dir(parent)?;
    let temp = parent.join(format!(
        ".loglem-{}-{}.tmp",
        std::process::id(),
        crate::timestamps::now_ns()
    ));
    let result = (|| -> Result<()> {
        let mut file = private_file(&temp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        fs::rename(&temp, path)?;
        sync_dir(parent)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

pub struct Lock {
    _file: File,
}
/// Quanto si aspetta il lock della configurazione prima di arrendersi. Le modifiche durano
/// millisecondi: un'attesa breve evita errori quando due operazioni si incrociano.
pub const CONFIG_LOCK_PATIENCE: std::time::Duration = std::time::Duration::from_secs(5);

impl Lock {
    /// Prende il lock subito, o fallisce. Serve anche a sapere se un altro processo lo tiene
    /// (per esempio il servizio acceso), quindi non aspetta.
    pub fn acquire(path: &Path) -> Result<Self> {
        Self::acquire_waiting(path, std::time::Duration::ZERO)
    }

    /// Come `acquire`, ma se il lock è occupato riprova per al massimo `patience`. Un lock
    /// può restare occupato per un istante anche quando nessuno lo usa davvero: un processo
    /// avviato in quel momento eredita il file aperto finché non parte il programma nuovo.
    pub fn acquire_waiting(path: &Path, patience: std::time::Duration) -> Result<Self> {
        let mut opts = OpenOptions::new();
        opts.read(true).write(true).create(true).truncate(false);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let file = opts.open(path)?;
        let contended = fs2::lock_contended_error().raw_os_error();
        let start = std::time::Instant::now();
        loop {
            match file.try_lock_exclusive() {
                Ok(()) => return Ok(Self { _file: file }),
                Err(error) if error.raw_os_error() == contended && start.elapsed() < patience => {
                    std::thread::sleep(std::time::Duration::from_millis(20))
                }
                Err(error) => {
                    return Err(error)
                        .with_context(|| format!("Another operation is using {}", path.display()))
                }
            }
        }
    }
}

/// 32 byte casuali dal sistema operativo (anche su Windows, dove non c'è /dev/urandom).
pub fn random_bytes() -> Result<[u8; 32]> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes)
        .map_err(|e| anyhow::anyhow!("Numeri casuali non disponibili: {e}"))?;
    Ok(bytes)
}

pub fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

/// Catena di impronte di un file, riga per riga: ogni passo unisce l'impronta precedente
/// e i byte della riga (a capo compreso). Due file con le stesse righe, in ordine, hanno la
/// stessa catena: serve a controllare un file senza tenerne una copia identica.
pub fn chain_next(previous: &str, line: &[u8]) -> String {
    let mut hash = Sha256::new();
    hash.update(previous.as_bytes());
    hash.update(line);
    format!("{:x}", hash.finalize())
}

/// Shared access for collection/search; exclusive access while relocating an archive.
pub struct DataAccess {
    _file: File,
}
impl DataAccess {
    fn open(dir: &Path) -> Result<File> {
        private_dir(dir)?;
        let mut opts = OpenOptions::new();
        opts.read(true).write(true).create(true).truncate(false);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        Ok(opts.open(dir.join("data-access.lock"))?)
    }
    pub fn read(dir: &Path) -> Result<Self> {
        let file = Self::open(dir)?;
        FileExt::try_lock_shared(&file).context("Archivio in manutenzione; riprova tra poco")?;
        Ok(Self { _file: file })
    }
    pub fn write(dir: &Path) -> Result<Self> {
        let file = Self::open(dir)?;
        let start = std::time::Instant::now();
        loop {
            match file.try_lock_exclusive() {
                Ok(()) => break,
                Err(error)
                    if error.kind() == std::io::ErrorKind::WouldBlock
                        && start.elapsed() < std::time::Duration::from_secs(10) =>
                {
                    std::thread::sleep(std::time::Duration::from_millis(25))
                }
                Err(error) => {
                    return Err(error)
                        .context("Raccolta o ricerca ancora in corso; riprova dopo la lettura")
                }
            }
        }
        Ok(Self { _file: file })
    }
}

pub fn file_digest(path: &Path) -> Result<String> {
    let mut file = File::open(path)?;
    let mut hash = Sha256::new();
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buffer)?;
        if n == 0 {
            break;
        }
        hash.update(&buffer[..n]);
    }
    Ok(format!("{:x}", hash.finalize()))
}

pub fn bytes_on_disk(path: &Path) -> u64 {
    [
        PathBuf::from(path),
        PathBuf::from(format!("{}-wal", path.display())),
        PathBuf::from(format!("{}-shm", path.display())),
    ]
    .iter()
    .filter_map(|p| fs::metadata(p).ok())
    .map(|m| m.len())
    .sum()
}

/// Durata in parole, per i messaggi: «45 secondi», «3 ore e 5 minuti», «2 giorni e 4 ore».
pub fn human_duration(nanos: i64) -> String {
    let seconds = (nanos / 1_000_000_000).max(0);
    let plural = |n: i64, one: &str, many: &str| format!("{n} {}", if n == 1 { one } else { many });
    let (days, hours, minutes) = (seconds / 86_400, seconds / 3_600 % 24, seconds / 60 % 60);
    match (days, hours, minutes) {
        (0, 0, 0) => plural(seconds, "secondo", "secondi"),
        (0, 0, m) => plural(m, "minuto", "minuti"),
        (0, h, 0) => plural(h, "ora", "ore"),
        (0, h, m) => format!(
            "{} e {}",
            plural(h, "ora", "ore"),
            plural(m, "minuto", "minuti")
        ),
        (d, 0, _) => plural(d, "giorno", "giorni"),
        (d, h, _) => format!(
            "{} e {}",
            plural(d, "giorno", "giorni"),
            plural(h, "ora", "ore")
        ),
    }
}

/// Nome dell'utente del terminale: `USER` su Linux e macOS, `USERNAME` su Windows.
pub fn current_user() -> Option<String> {
    ["USER", "USERNAME"]
        .iter()
        .filter_map(|name| std::env::var(name).ok())
        .find(|value| !value.is_empty())
}

/// Identità di un file su Windows: numero di serie del volume e indice del file. Due nomi
/// dello stesso file (hard link) hanno la stessa identità, come dispositivo e inode su Unix.
#[cfg(windows)]
pub fn windows_file_id(path: &Path) -> Option<String> {
    use std::os::windows::{fs::OpenOptionsExt, io::AsRawHandle};

    #[repr(C)]
    struct ByHandleFileInformation {
        attributes: u32,
        created: [u32; 2],
        accessed: [u32; 2],
        written: [u32; 2],
        volume_serial: u32,
        size_high: u32,
        size_low: u32,
        links: u32,
        index_high: u32,
        index_low: u32,
    }
    extern "system" {
        fn GetFileInformationByHandle(
            file: *mut std::ffi::c_void,
            information: *mut ByHandleFileInformation,
        ) -> i32;
    }

    // Condivisione completa: non blocca il programma che scrive il log.
    let file = OpenOptions::new()
        .read(true)
        .share_mode(0x1 | 0x2 | 0x4)
        .open(path)
        .ok()?;
    let mut info = std::mem::MaybeUninit::<ByHandleFileInformation>::zeroed();
    // SAFETY: l'handle appartiene a `file`, ancora aperto; `info` ha il layout della struttura
    // BY_HANDLE_FILE_INFORMATION di Windows e la chiamata la riempie per intero.
    let ok = unsafe { GetFileInformationByHandle(file.as_raw_handle(), info.as_mut_ptr()) };
    if ok == 0 {
        return None;
    }
    // SAFETY: la chiamata è riuscita, quindi la struttura è inizializzata.
    let info = unsafe { info.assume_init() };
    Some(format!(
        "{:x}:{:x}{:08x}",
        info.volume_serial, info.index_high, info.index_low
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn a_busy_lock_fails_at_once_or_is_waited_for() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("config.lock");
        let held = Lock::acquire(&path)?;
        // Occupato: senza attesa fallisce subito, con un'attesa breve anche.
        assert!(Lock::acquire(&path).is_err());
        assert!(Lock::acquire_waiting(&path, Duration::from_millis(60)).is_err());
        // Si libera mentre si aspetta: il lock arriva.
        let release = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(150));
            drop(held);
        });
        Lock::acquire_waiting(&path, Duration::from_secs(5))?;
        release.join().unwrap();
        Ok(())
    }
}
