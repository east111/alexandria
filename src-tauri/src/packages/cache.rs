//! The extracted-files cache: one directory per package hash under the
//! profile's package cache. Blocking; runs inside `spawn_blocking`.
//!
//! A directory named by a hash is served while it is being extracted (see
//! [`super::extraction`]), but it counts as extracted only once its
//! completion mark, a sibling file, is written after the last file lands.
//! Dropping removes the mark before it renames the directory aside and
//! deletes it, so a crash at any point leaves either a whole, marked
//! directory or something [`clear_scratch`] removes.

use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};

/// Prefix of the empty file that marks a package directory whole.
const COMPLETE: &str = ".complete-";
/// Prefix of a directory being deleted.
const DROPPING: &str = ".drop-";
/// Prefix of an archive copied out of the content store for one extraction.
pub(super) const EXPORTED: &str = ".archive-";
/// Prefix of a draft archive being imported.
pub(super) const IMPORTING: &str = ".import-";

pub(super) fn extracted_path(cache: &Path, hash: &str) -> PathBuf {
    cache.join(hash)
}

fn mark_path(cache: &Path, hash: &str) -> PathBuf {
    cache.join(format!("{COMPLETE}{hash}"))
}

/// Whether the package directory for `hash` is whole: every file landed and
/// the completion mark written.
pub(super) fn is_extracted(cache: &Path, hash: &str) -> bool {
    extracted_path(cache, hash).is_dir() && mark_path(cache, hash).is_file()
}

/// Marks the package directory for `hash` whole. Call once its last file
/// has landed.
pub(super) fn mark_complete(cache: &Path, hash: &str) -> io::Result<()> {
    File::create(mark_path(cache, hash)).map(drop)
}

/// Moves the cache directory for `hash` out of the way, so nothing can find
/// it any more, and returns where it went. `None` when nothing was there.
pub(super) fn retire(cache: &Path, hash: &str) -> io::Result<Option<PathBuf>> {
    match fs::remove_file(mark_path(cache, hash)) {
        Ok(()) => {}
        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
        Err(error) => return Err(error),
    }
    let target = extracted_path(cache, hash);
    let aside = cache.join(format!("{DROPPING}{hash}-{}", uuid::Uuid::new_v4()));
    match fs::rename(&target, &aside) {
        Ok(()) => Ok(Some(aside)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

/// Deletes every retired directory.
pub(super) fn empty_trash(cache: &Path) -> io::Result<()> {
    for entry in fs::read_dir(cache)? {
        let entry = entry?;
        if entry.file_name().to_string_lossy().starts_with(DROPPING) {
            remove(&entry.path())?;
        }
    }
    Ok(())
}

/// Retires what an interrupted extraction, export or import left behind: a
/// package directory without its completion mark, a mark without its
/// directory, and scratch files. Call only while nothing is extracting or
/// importing: at profile start, before commands are admitted.
pub(super) fn clear_scratch(cache: &Path, archives: &Path) -> io::Result<()> {
    for entry in fs::read_dir(cache)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let half_extracted = super::checked_hash(&name).is_ok_and(|hash| hash == name)
            && !mark_path(cache, &name).is_file();
        let lone_mark = name
            .strip_prefix(COMPLETE)
            .is_some_and(|hash| !extracted_path(cache, hash).is_dir());
        if lone_mark {
            fs::remove_file(entry.path())?;
        } else if half_extracted || name.starts_with(EXPORTED) {
            let aside = cache.join(format!("{DROPPING}{}", uuid::Uuid::new_v4()));
            fs::rename(entry.path(), aside)?;
        }
    }
    for entry in fs::read_dir(archives)? {
        let entry = entry?;
        if entry.file_name().to_string_lossy().starts_with(IMPORTING) {
            fs::remove_file(entry.path())?;
        }
    }
    Ok(())
}

/// Removes a file or a directory tree without following links.
fn remove(path: &Path) -> io::Result<()> {
    let kind = fs::symlink_metadata(path)?.file_type();
    if kind.is_dir() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    }
}
