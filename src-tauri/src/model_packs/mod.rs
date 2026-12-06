//! Device-wide model downloads used for on-device search and speech.
pub(crate) mod directory;
pub mod download;
pub(crate) mod meaning;
pub mod registry;

use registry::PackSpec;
use serde::Serialize;
use std::fs;
use std::io;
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
    UnknownCost,
    Cancelled,
}

pub struct SearchPackStore {
    memory: meaning::Memory,
    directory: directory::PackDirectory,
    operation: tokio::sync::Mutex<()>,
    active: Mutex<Option<CancellationToken>>,
    pack: PackSpec<'static, 2>,
}

impl SearchPackStore {
    pub fn new(root: PathBuf, pack: PackSpec<'static, 2>) -> Self {
        Self {
            memory: Default::default(),
            directory: directory::PackDirectory::new(&root, pack.id),
            pack,
            operation: Default::default(),
            active: Default::default(),
        }
    }
    // Opening the palette must never hash an installed graph or wait for a transfer.
    pub(crate) fn offer_size_if_absent(&self) -> io::Result<Option<u64>> {
        let Ok(_operation) = self.operation.try_lock() else {
            return Ok(None);
        };
        if self
            .active
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .is_some()
        {
            return Ok(None);
        }
        Ok((!self.directory.has_installation()?).then(|| self.pack.size_bytes()))
    }

    async fn disk_state(&self) -> io::Result<PackState> {
        let dir = self.directory.live.clone();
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
            self.directory.recover()?;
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
        metered: impl FnOnce() -> Option<bool> + Send + 'static,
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
        self.directory.recover()?;
        if self.disk_state().await? == PackState::Ready {
            return Ok(InstallOutcome::Installed);
        }
        if cancel.is_cancelled() {
            return Ok(InstallOutcome::Cancelled);
        }
        if !allow_metered {
            match tokio::task::spawn_blocking(metered).await? {
                Some(false) => {}
                Some(true) => return Ok(InstallOutcome::NeedsConsent),
                None => return Ok(InstallOutcome::UnknownCost),
            }
        }
        let stage = self.directory.stage()?;
        for file in self.pack.files {
            match download::download_file(client, file, stage.path(), &mut |_| {}, &cancel).await {
                Ok(()) => {}
                Err(download::Error::Cancelled) => return Ok(InstallOutcome::Cancelled),
                Err(err) => return Err(err.into()),
            }
        }
        fs::write(stage.path().join("revision"), self.pack.revision)?;
        fs::write(stage.path().join("LICENSE"), include_bytes!("E5-LICENSE"))?;
        if cancel.is_cancelled() {
            return Ok(InstallOutcome::Cancelled);
        }
        stage.publish()?;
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
        self.directory.remove()?;
        self.unload_encoder();
        Ok(())
    }
}

struct Transfer<'a>(&'a SearchPackStore);

impl Drop for Transfer<'_> {
    fn drop(&mut self) {
        *self.0.active.lock().unwrap_or_else(|p| p.into_inner()) = None;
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
