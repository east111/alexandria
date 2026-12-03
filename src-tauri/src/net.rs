//! Whether this device's internet connection is metered.
//!
//! A connection is metered when the platform says data costs the user:
//! mobile data or a hotspot on Android (`ConnectivityManager`), an expensive
//! or Low Data Mode path on iOS (Network.framework's path monitor). Desktop
//! connections always count as unmetered. Plugin downloads wait for an
//! unmetered connection above a size threshold, and phones serve plugin
//! files to peers only while unmetered.

/// True on a phone or tablet build.
pub const fn is_phone() -> bool {
    cfg!(any(target_os = "ios", target_os = "android"))
}

/// Begin watching the connection where the platform reports it by
/// callback (iOS), so the first answer is ready before it is needed.
/// Elsewhere this does nothing.
pub fn start() {
    imp::start();
}

/// Whether the current connection is metered. When the platform cannot
/// answer (no connection, an error, or iOS before its first report) the
/// answer is "metered", the cautious choice for both uses.
pub fn is_metered() -> bool {
    imp::is_metered()
}

#[cfg(not(any(target_os = "ios", target_os = "android")))]
mod imp {
    pub fn start() {}

    pub fn is_metered() -> bool {
        false
    }
}

#[cfg(target_os = "android")]
mod imp {
    use jni::objects::JValue;

    pub fn start() {}

    pub fn is_metered() -> bool {
        query().unwrap_or_else(|e| {
            log::warn!("metered check failed, assuming metered: {e}");
            true
        })
    }

    /// `ConnectivityManager.isActiveNetworkMetered()`, through the
    /// Application context `JNI_OnLoad` keeps in `ndk_context`. Needs
    /// `ACCESS_NETWORK_STATE`, which the manifest declares.
    fn query() -> Result<bool, String> {
        let ctx = ndk_context::android_context();
        // SAFETY: `ndk_context` was initialised in JNI_OnLoad with the
        // process JavaVM and a leaked global ref to the Application; both
        // stay valid for the life of the process.
        let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.map_err(|e| e.to_string())?;
        let mut env = vm.attach_current_thread().map_err(|e| e.to_string())?;
        env.with_local_frame(8, |env| -> jni::errors::Result<bool> {
            let app = crate::av_permissions::jni::local_ref_from_global(env, ctx.context().cast())?;
            let name = env.new_string("connectivity")?;
            let manager = env
                .call_method(
                    &app,
                    "getSystemService",
                    "(Ljava/lang/String;)Ljava/lang/Object;",
                    &[JValue::Object(&name)],
                )
                .and_then(|v| v.l())?;
            if manager.is_null() {
                return Ok(true);
            }
            env.call_method(&manager, "isActiveNetworkMetered", "()Z", &[])
                .and_then(|v| v.z())
        })
        .map_err(|e| e.to_string())
    }
}

#[cfg(target_os = "ios")]
mod imp {
    //! Network.framework's C API, called directly: a path monitor on a
    //! global dispatch queue records each new path's cost in an atomic.

    use std::ffi::c_void;
    use std::sync::atomic::{AtomicU8, Ordering};
    use std::sync::Once;

    const UNKNOWN: u8 = 0;
    const UNMETERED: u8 = 1;
    const METERED: u8 = 2;

    static STATE: AtomicU8 = AtomicU8::new(UNKNOWN);
    static START: Once = Once::new();

    type PathHandler = block2::Block<dyn Fn(*mut c_void)>;

    #[link(name = "Network", kind = "framework")]
    extern "C" {
        fn nw_path_monitor_create() -> *mut c_void;
        fn nw_path_monitor_set_queue(monitor: *mut c_void, queue: *mut c_void);
        fn nw_path_monitor_set_update_handler(monitor: *mut c_void, handler: &PathHandler);
        fn nw_path_monitor_start(monitor: *mut c_void);
        fn nw_path_is_expensive(path: *mut c_void) -> bool;
        fn nw_path_is_constrained(path: *mut c_void) -> bool;
    }

    extern "C" {
        fn dispatch_get_global_queue(identifier: isize, flags: usize) -> *mut c_void;
    }

    pub fn start() {
        START.call_once(|| {
            let handler = block2::RcBlock::new(|path: *mut c_void| {
                // SAFETY: Network.framework passes a valid path object that
                // lives for the duration of this callback.
                let metered = unsafe { nw_path_is_expensive(path) || nw_path_is_constrained(path) };
                STATE.store(if metered { METERED } else { UNMETERED }, Ordering::Relaxed);
            });
            // SAFETY: plain C calls on objects Network.framework returns.
            // The monitor copies the handler block. The monitor is never
            // cancelled or released: it watches for the life of the process.
            unsafe {
                let monitor = nw_path_monitor_create();
                if monitor.is_null() {
                    log::warn!("network path monitor unavailable");
                    return;
                }
                nw_path_monitor_set_queue(monitor, dispatch_get_global_queue(0, 0));
                nw_path_monitor_set_update_handler(monitor, &handler);
                nw_path_monitor_start(monitor);
            }
        });
    }

    pub fn is_metered() -> bool {
        start();
        STATE.load(Ordering::Relaxed) != UNMETERED
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn desktop_connections_are_unmetered() {
        if !super::is_phone() {
            super::start();
            assert!(!super::is_metered());
        }
    }
}
