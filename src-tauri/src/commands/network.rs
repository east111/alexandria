//! The device's connection, as the download screens need it.

/// Whether the current connection is metered (see [`crate::net`]). Always
/// `false` on desktop.
#[tauri::command]
pub fn network_is_metered() -> Result<bool, String> {
    Ok(crate::net::is_metered())
}
