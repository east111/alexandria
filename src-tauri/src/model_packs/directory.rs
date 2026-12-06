//! Publish all verified files together. The caller holds the lock for this pack.
use std::path::{Path, PathBuf};
use std::{fs, io};

pub(crate) struct PackDirectory {
    pub live: PathBuf,
    incoming: PathBuf,
    previous: PathBuf,
}

impl PackDirectory {
    pub fn new(root: &Path, id: &str) -> Self {
        Self {
            live: root.join(id),
            incoming: root.join(format!(".{id}.incoming")),
            previous: root.join(format!(".{id}.previous")),
        }
    }

    pub fn has_installation(&self) -> io::Result<bool> {
        Ok(self.live.try_exists()? || self.previous.try_exists()?)
    }

    // A crash between the two renames leaves the old complete pack in previous.
    pub fn recover(&self) -> io::Result<()> {
        discard(&self.incoming)?;
        if self.previous.try_exists()? && !self.live.try_exists()? {
            fs::rename(&self.previous, &self.live)
        } else {
            discard(&self.previous)
        }
    }

    pub fn stage(&self) -> io::Result<StagingDirectory<'_>> {
        fs::create_dir_all(&self.incoming)?;
        Ok(StagingDirectory(self))
    }

    pub fn remove(&self) -> io::Result<()> {
        self.recover()?;
        if self.live.try_exists()? {
            fs::rename(&self.live, &self.incoming)?;
            discard(&self.incoming)?;
        }
        Ok(())
    }
}

pub(crate) struct StagingDirectory<'a>(&'a PackDirectory);

impl StagingDirectory<'_> {
    pub fn path(&self) -> &Path {
        &self.0.incoming
    }

    pub fn publish(self) -> io::Result<()> {
        let dir = self.0;
        if dir.live.try_exists()? {
            fs::rename(&dir.live, &dir.previous)?;
        }
        if let Err(error) = fs::rename(&dir.incoming, &dir.live) {
            dir.recover()?;
            return Err(error);
        }
        // Publication has committed. Recovery also retries this cleanup.
        if let Err(error) = discard(&dir.previous) {
            log::warn!("model pack backup cleanup: {error}");
        }
        Ok(())
    }
}

impl Drop for StagingDirectory<'_> {
    fn drop(&mut self) {
        if let Err(error) = discard(&self.0.incoming) {
            log::warn!("model pack staging cleanup: {error}");
        }
    }
}

fn discard(path: &Path) -> io::Result<()> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_dir() => fs::remove_dir_all(path),
        Ok(_) => fs::remove_file(path),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e),
    }
}
