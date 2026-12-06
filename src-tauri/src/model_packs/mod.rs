//! Device-wide model downloads used for on-device search and speech.
pub mod download;
pub mod registry;

use registry::PackSpec;
use serde::Serialize;
use std::fs;
use std::io::{self, ErrorKind};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tokio_util::sync::CancellationToken;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum PackState {
    Absent,
    Downloading,
    Ready,
    Damaged,
    WrongRevision,
}

#[derive(Debug, Serialize)]
pub struct PackStatus {
    pub state: PackState,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum InstallOutcome {
    Installed,
    NeedsConsent,
    Cancelled,
}

pub struct SearchPackStore {
    root: PathBuf,
    operation: tokio::sync::Mutex<()>,
    active: Mutex<Option<CancellationToken>>,
    pack: PackSpec<'static, 2>,
}

impl SearchPackStore {
    pub fn new(root: PathBuf, pack: PackSpec<'static, 2>) -> Self {
        Self {
            root,
            pack,
            operation: Default::default(),
            active: Default::default(),
        }
    }
    fn live(&self) -> PathBuf {
        self.root.join(self.pack.id)
    }

    fn stage(&self) -> PathBuf {
        self.root.join(".incoming")
    }

    fn previous(&self) -> PathBuf {
        self.root.join(".previous")
    }

    // Called under the operation lock, including on the first status after a restart.
    fn recover(&self) -> io::Result<()> {
        discard(&self.stage())?;
        let previous = self.previous();
        if previous.try_exists()? && !self.live().try_exists()? {
            fs::rename(previous, self.live())?;
        } else {
            discard(&previous)?;
        }
        Ok(())
    }

    async fn disk_state(&self) -> io::Result<PackState> {
        let dir = self.live();
        let pack = self.pack;
        tokio::task::spawn_blocking(move || inspect(&dir, pack)).await?
    }

    pub async fn status(&self) -> io::Result<PackStatus> {
        let downloading = self
            .active
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .is_some();
        let state = if downloading {
            PackState::Downloading
        } else {
            let _operation = self.operation.lock().await;
            self.recover()?;
            self.disk_state().await?
        };
        Ok(PackStatus {
            state,
            size_bytes: self.pack.size_bytes(),
        })
    }

    pub async fn install(
        &self,
        client: &reqwest::Client,
        allow_metered: bool,
        is_metered: impl Fn() -> bool,
    ) -> anyhow::Result<InstallOutcome> {
        let cancel = CancellationToken::new();
        let registration = {
            let mut active = self.active.lock().unwrap_or_else(|p| p.into_inner());
            anyhow::ensure!(active.is_none(), "search pack download already in progress");
            *active = Some(cancel.clone());
            Transfer(self)
        };
        let _operation = self.operation.lock().await;
        let _registration = registration;
        self.recover()?;
        if self.disk_state().await? == PackState::Ready {
            return Ok(InstallOutcome::Installed);
        }
        if cancel.is_cancelled() {
            return Ok(InstallOutcome::Cancelled);
        }
        if !allow_metered && is_metered() {
            return Ok(InstallOutcome::NeedsConsent);
        }
        let stage = self.stage();
        fs::create_dir_all(&stage)?;
        let _cleanup = StagingDirectory(&stage);
        for file in self.pack.files {
            match download::download_file(client, file, &stage, &mut |_| {}, &cancel).await {
                Ok(()) => {}
                Err(download::Error::Cancelled) => return Ok(InstallOutcome::Cancelled),
                Err(err) => return Err(err.into()),
            }
        }
        fs::write(stage.join("revision"), self.pack.revision)?;
        fs::write(stage.join("LICENSE"), include_bytes!("E5-LICENSE"))?;
        if cancel.is_cancelled() {
            return Ok(InstallOutcome::Cancelled);
        }
        let live = self.live();
        let previous = self.previous();
        if live.try_exists()? {
            fs::rename(&live, &previous)?;
        }
        if let Err(err) = fs::rename(&stage, &live) {
            self.recover()?;
            return Err(err.into());
        }
        discard(&previous)?;
        Ok(InstallOutcome::Installed)
    }

    fn request_cancel(&self) {
        if let Some(token) = self
            .active
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .as_ref()
        {
            token.cancel();
        }
    }

    pub async fn cancel(&self) {
        self.request_cancel();
        let _finished = self.operation.lock().await;
    }

    pub async fn remove(&self) -> io::Result<()> {
        self.request_cancel();
        let _operation = self.operation.lock().await;
        self.recover()?;
        if self.live().try_exists()? {
            fs::rename(self.live(), self.stage())?;
            discard(&self.stage())?;
        }
        Ok(())
    }
}

struct StagingDirectory<'a>(&'a Path);

impl Drop for StagingDirectory<'_> {
    fn drop(&mut self) {
        let _ = discard(self.0);
    }
}

struct Transfer<'a>(&'a SearchPackStore);

impl Drop for Transfer<'_> {
    fn drop(&mut self) {
        *self.0.active.lock().unwrap_or_else(|p| p.into_inner()) = None;
    }
}

fn discard(path: &Path) -> io::Result<()> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_dir() => fs::remove_dir_all(path),
        Ok(_) => fs::remove_file(path),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e),
    }
}

fn inspect(dir: &Path, pack: PackSpec<'_, 2>) -> std::io::Result<PackState> {
    if !dir.try_exists()? {
        return Ok(PackState::Absent);
    }
    match std::fs::read_to_string(dir.join("revision")) {
        Ok(rev) if rev != pack.revision => return Ok(PackState::WrongRevision),
        Err(_) => return Ok(PackState::Damaged),
        _ => {}
    }
    for file in pack.files {
        let path = dir.join(file.name);
        if download::file_len(&path) != Some(file.size)
            || !download::file_sha256(&path).is_ok_and(|digest| digest == file.sha256)
        {
            return Ok(PackState::Damaged);
        }
    }
    Ok(PackState::Ready)
}

#[cfg(test)]
pub(crate) mod tests;
