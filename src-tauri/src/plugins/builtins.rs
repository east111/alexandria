//! First-party plugin bundles shipped with the host binary.
//!
//! Every built-in element type the app ships is, architecturally, a plugin.
//! The bundle source lives at `plugins/builtin/<slug>/`. The binary embeds
//! each built-in's manifest and grader via `include_bytes!`, but only MCQ
//! (the one global plugin) embeds its screen. Every other built-in's screen
//! files are listed by hash in [`screen_index`](crate::plugins::screen_index)
//! and fetched into the device store when a course needs them; installing
//! links them into the profile's plugin directory. See
//! [`registry::install_builtin`]. Idempotent: same CID = no-op.

use std::path::Path;

use crate::db::Database;
use crate::plugins::catalog;
use crate::plugins::files::DeviceStore;
use crate::plugins::identity::PluginRef;
use crate::plugins::manifest;
use crate::plugins::registry::{self, BuiltinBundle, InstallStats};

/// MCQ — single + multi multiple-choice questions, graded by
/// `mcq-grader.wasm` in the deterministic Wasmtime sandbox.
const MCQ_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "mcq",
    manifest_json: include_bytes!("../../../plugins/builtin/mcq/manifest.json"),
    grader_wasm: Some(include_bytes!(
        "../../../plugins/builtin/mcq-grader/dist/mcq_grader.wasm"
    )),
    ui_files: &[
        (
            "ui/index.html",
            include_bytes!("../../../plugins/builtin/mcq/ui/index.html"),
        ),
        (
            "ui/app.js",
            include_bytes!("../../../plugins/builtin/mcq/ui/app.js"),
        ),
    ],
};

/// Music Instrument Trainer — interactive demo of the capability-prompt
/// flow. Requests the microphone, displays a live amplitude meter. No
/// grader (interactive only). Acts as the canonical Phase 1 + Phase 3
/// end-to-end demo from the plan.
const MUSIC_TRAINER_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "music-trainer",
    manifest_json: include_bytes!("../../../plugins/builtin/music-trainer/manifest.json"),
    grader_wasm: None,
    ui_files: &[],
};

const WORKOUT_ASSIST_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "workout-assist",
    manifest_json: include_bytes!("../../../plugins/builtin/workout-assist/manifest.json"),
    grader_wasm: None,
    ui_files: &[],
};

/// 3D Model Explorer — turn, take apart and rebuild 3D models (a DNA double
/// helix, the human body, or a model the instructor uploads) and answer
/// challenges by tapping, naming, ordering and reassembling their parts.
/// Interactive and self-checked (no grader). Requests no capabilities.
const MODEL_EXPLORER_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "model-explorer",
    manifest_json: include_bytes!("../../../plugins/builtin/model-explorer/manifest.json"),
    grader_wasm: None,
    ui_files: &[],
};

/// Music Reviews — listens to a learner's instrument and marks each note
/// in a target sequence correct or wrong using live autocorrelation
/// pitch detection. Interactive (no grader). Requests microphone.
const MUSIC_REVIEWS_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "music-reviews",
    manifest_json: include_bytes!("../../../plugins/builtin/music-reviews/manifest.json"),
    grader_wasm: None,
    ui_files: &[],
};

/// IRL Review — learner submits work in any format to the local
/// instructor inbox; an instructor posts back a score, written feedback,
/// and per-skill ratings. Interactive (no grader). No capabilities.
const IRL_REVIEW_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "irl-review",
    manifest_json: include_bytes!("../../../plugins/builtin/irl-review/manifest.json"),
    grader_wasm: None,
    ui_files: &[],
};

/// Language Lab — language-practice activities (dictation, reading with a
/// glossary, writing, sentence builder, read aloud). The first four are
/// graded by `language-lab-grader.wasm`; read-aloud recordings go to the
/// instructor inbox and the host's on-device pronunciation check. Requests
/// microphone + ml_inference. UI copy is bilingual Hindi/English.
const LANGUAGE_LAB_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "language-lab",
    manifest_json: include_bytes!("../../../plugins/builtin/language-lab/manifest.json"),
    grader_wasm: Some(include_bytes!(
        "../../../plugins/builtin/language-lab-grader/dist/language_lab_grader.wasm"
    )),
    ui_files: &[],
};

/// Chart Maker — type y = f(x) and see its graph in a Normal or Scientific
/// calculator, or find the function that draws an author's target graph.
/// The challenge is graded by `chart-maker-grader.wasm`, which samples both
/// functions across the range. Has an author editor; no capabilities.
const CHART_MAKER_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "chart-maker",
    manifest_json: include_bytes!("../../../plugins/builtin/chart-maker/manifest.json"),
    grader_wasm: Some(include_bytes!(
        "../../../plugins/builtin/chart-maker-grader/dist/chart_maker_grader.wasm"
    )),
    ui_files: &[],
};

/// Code Editor: JavaScript — graded coding element (v0.1.1: lazy wasm load, main
/// thread, instant-eval toggle). The learner writes JS in a
/// CodeMirror 6 editor; the same Boa wasm engine powers both in-browser live
/// eval (run on the iframe main thread from `ui/vendor/runner-wasm.js` — the
/// sandboxed opaque-origin iframe can't spawn a cross-origin `plugin://` Worker)
/// and the host-side credential grader (`editor-javascript-grader.wasm`, run in
/// the deterministic Wasmtime sandbox). The grader wasm is import-stubbed to zero
/// imports; `ui/vendor/*` are build-time produced by `editor-shared/build.sh`.
const EDITOR_JS_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "editor-javascript",
    manifest_json: include_bytes!("../../../plugins/builtin/editor-javascript/manifest.json"),
    grader_wasm: Some(include_bytes!(
        "../../../plugins/builtin/editor-javascript/grader/dist/editor_javascript_grader.wasm"
    )),
    ui_files: &[],
};

/// Code Editor: TypeScript — graded coding element. Identical to the JavaScript
/// editor except the Boa runner strips TypeScript types (bundled sucrase, run
/// in-engine) before executing. Same zero-import grader wasm + in-browser worker.
const EDITOR_TS_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "editor-typescript",
    manifest_json: include_bytes!("../../../plugins/builtin/editor-typescript/manifest.json"),
    grader_wasm: Some(include_bytes!(
        "../../../plugins/builtin/editor-typescript/grader/dist/editor_typescript_grader.wasm"
    )),
    ui_files: &[],
};

/// Code Editor: C++ — graded coding element. The learner writes C/C++,
/// interpreted by the bundled JSCPP engine running inside the same Boa wasm core
/// (both for in-browser live eval and the deterministic Wasmtime grader). Intro
/// subset only (no STL/templates).
const EDITOR_CPP_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "editor-cpp",
    manifest_json: include_bytes!("../../../plugins/builtin/editor-cpp/manifest.json"),
    grader_wasm: Some(include_bytes!(
        "../../../plugins/builtin/editor-cpp/grader/dist/editor_cpp_grader.wasm"
    )),
    ui_files: &[],
};

/// Code Editor: Python — graded coding element. The learner writes Python; it
/// runs on the RustPython VM (pure Rust) compiled to a zero-import wasm — both
/// for in-browser live eval and the deterministic Wasmtime grader. Teaching
/// subset (builtins only; no `import math`).
const EDITOR_PYTHON_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "editor-python",
    manifest_json: include_bytes!("../../../plugins/builtin/editor-python/manifest.json"),
    grader_wasm: Some(include_bytes!(
        "../../../plugins/builtin/editor-python/grader/dist/editor_python_grader.wasm"
    )),
    ui_files: &[],
};

/// Code Editors (collection) — runs no code itself; its manifest declares the
/// per-language editor plugins as `dependencies`, so installing it pulls them
/// in. Must be registered AFTER its dependencies in `BUILTIN_PLUGINS` so
/// dependency resolution finds them already installed. Interactive landing UI.
/// Course-scoped (like its editor deps): installed during profile content setup.
const EDITORS_BUNDLE: BuiltinBundle<'static> = BuiltinBundle {
    slug: "editors",
    manifest_json: include_bytes!("../../../plugins/builtin/editors/manifest.json"),
    grader_wasm: None,
    ui_files: &[],
};

/// Every built-in plugin shipped with this binary. Mostly order-independent
/// (installs are idempotent), but a plugin that declares `dependencies` must
/// appear *after* the plugins it depends on, since dependency resolution at
/// install time requires the dependencies to already be installed. The
/// `editor-*` language plugins therefore precede the `editors` collection.
pub const BUILTIN_PLUGINS: &[BuiltinBundle<'static>] = &[
    MCQ_BUNDLE,
    MUSIC_TRAINER_BUNDLE,
    MUSIC_REVIEWS_BUNDLE,
    WORKOUT_ASSIST_BUNDLE,
    MODEL_EXPLORER_BUNDLE,
    IRL_REVIEW_BUNDLE,
    LANGUAGE_LAB_BUNDLE,
    CHART_MAKER_BUNDLE,
    EDITOR_JS_BUNDLE,
    EDITOR_TS_BUNDLE,
    EDITOR_CPP_BUNDLE,
    EDITOR_PYTHON_BUNDLE,
    // Collection last: it depends on the four editor plugins above.
    EDITORS_BUNDLE,
];

/// CID of the built-in MCQ plugin's manifest: the exact bundle this binary
/// ships, as the credential gate and tests see it.
pub fn mcq_plugin_cid() -> String {
    crate::plugins::verifier::compute_plugin_cid(MCQ_BUNDLE.manifest_json)
}

/// The reference every `mcq` assessment item resolves its grader through:
/// the built-in MCQ plugin's manifest id at the version this binary ships.
pub fn mcq_plugin_ref() -> PluginRef {
    bundle_ref(&MCQ_BUNDLE).expect("the embedded MCQ manifest is valid")
}

/// The reference naming exactly this bundle's version: its manifest id and
/// version. What a lesson authored against it stores.
pub fn bundle_ref(bundle: &BuiltinBundle<'_>) -> Result<PluginRef, String> {
    let m = manifest::parse_and_validate(bundle.manifest_json)?;
    Ok(PluginRef::new(m.id, m.version))
}

/// The built-in bundle that satisfies `plugin_ref`, if this binary ships one:
/// same manifest id, compatible (semver caret), at least the minimum. Uses the same
/// rule as [`crate::plugins::registry::resolve`] does for installed plugins.
pub fn find_bundle_for(plugin_ref: &PluginRef) -> Option<&'static BuiltinBundle<'static>> {
    let candidates: Vec<(String, &'static BuiltinBundle<'static>)> = BUILTIN_PLUGINS
        .iter()
        .filter_map(|b| {
            let m = manifest::parse_and_validate(b.manifest_json).ok()?;
            (m.id == plugin_ref.plugin_id).then_some((m.version, b))
        })
        .collect();
    plugin_ref.newest(candidates.iter().map(|(v, b)| (v.as_str(), *b)))
}

/// The catalog keeps the newest announcement time it has seen, so a fixed
/// floor lets a builtin's row be refreshed on every start without its listed
/// date moving.
const CATALOG_EPOCH: &str = "1970-01-01T00:00:00+00:00";

/// Identifies the built-in plugin bytes this binary carries: the app version
/// plus a fingerprint of `plugins/builtin/` taken by `build.rs`. Startup
/// rewrites installed builtins' files only when this differs from the value
/// recorded by the last refresh.
pub const BUILD_ID: &str = concat!(
    env!("CARGO_PKG_VERSION"),
    "+",
    env!("ALEX_BUILTIN_PLUGINS_FINGERPRINT")
);

/// The builtin bundle whose manifest CID equals `cid`, if any. An integrity
/// lookup: it answers whether these exact manifest bytes are the ones this
/// binary ships (the credential gate, grader loading). References from
/// stored data resolve through [`find_bundle_for`] instead.
pub fn find_bundle_by_cid(cid: &str) -> Option<&'static BuiltinBundle<'static>> {
    BUILTIN_PLUGINS
        .iter()
        .find(|b| crate::plugins::verifier::compute_plugin_cid(b.manifest_json) == cid)
}

/// The manifest `id` of the built-in whose manifest CID is `cid`, if this
/// binary ships one.
pub fn builtin_plugin_id(cid: &str) -> Option<String> {
    let bundle = find_bundle_by_cid(cid)?;
    let manifest: serde_json::Value = serde_json::from_slice(bundle.manifest_json).ok()?;
    manifest["id"].as_str().map(str::to_owned)
}

/// The builtin bundle whose manifest `id` (`did:key:<author>#<slug>`) equals
/// `id`, if any. Used to resolve a plugin's declared `dependencies` (which name
/// ids, not CIDs) to installable bundles.
pub fn find_bundle_by_id(id: &str) -> Option<&'static BuiltinBundle<'static>> {
    BUILTIN_PLUGINS.iter().find(|b| {
        manifest::parse_and_validate(b.manifest_json)
            .map(|m| m.id == id)
            .unwrap_or(false)
    })
}

/// Bring this machine's built-in plugins up to date. Called from
/// `AppState::open_database` once the DB is unlocked and migrated.
///
/// A plugin takes up space on a device only once something on that device
/// uses it, so only *global*-scoped builtins install here, and MCQ is the only
/// one. Everything else is course-scoped: it installs when a learner enrols in
/// a course that needs it (`commands::plugins::install_course_plugins`) or when
/// one of its activities is first opened (`commands::plugins::plugin_ensure_installed`).
/// Installed builtins have their files rewritten only when [`BUILD_ID`]
/// differs from the build that last refreshed them, so an app update reaches
/// them without every launch rewriting every file.
///
/// Every builtin is listed in the plugin catalog whether or not it is
/// installed, so authors can find it; catalog rows for builtin CIDs this
/// binary no longer ships are dropped.
///
/// Errors on individual builtins are logged but do not fail the call —
/// a corrupt embedded bundle should not block app startup.
pub fn install_all(db: &Database, plugins_dir: &Path, store: &DeviceStore) -> InstallStats {
    install_all_for_build(db, plugins_dir, store, BUILD_ID)
}

fn install_all_for_build(
    db: &Database,
    plugins_dir: &Path,
    store: &DeviceStore,
    build: &str,
) -> InstallStats {
    use crate::domain::plugin::PluginScope;
    use crate::plugins::verifier;

    let mut stats = InstallStats::default();
    match registry::rebase_install_paths(db, plugins_dir) {
        Ok(n) if n > 0 => log::info!("plugins: {n} install path(s) moved to this data directory"),
        Ok(_) => {}
        Err(e) => log::warn!("plugins: install paths not rebased: {e}"),
    }
    // Installed builtins' files only change when the binary does, so rewrite
    // them only when this build differs from the one that last refreshed them.
    let refresh = refreshed_build(db).as_deref() != Some(build);
    // Every builtin CID that legitimately belongs on this machine — used to
    // prune only *stale* builtin rows (old manifests). Includes course-scoped
    // CIDs even when not installed this run, so an editor a learner installed on
    // enrollment is never pruned on the next startup.
    let mut keep_cids: Vec<String> = Vec::with_capacity(BUILTIN_PLUGINS.len());
    for bundle in BUILTIN_PLUGINS {
        let cid = verifier::compute_plugin_cid(bundle.manifest_json);
        keep_cids.push(cid.clone());

        let parsed = manifest::parse_and_validate(bundle.manifest_json).ok();
        if let Some(parsed) = &parsed {
            let announcement = catalog::announcement_from_manifest(&cid, parsed, CATALOG_EPOCH);
            if let Err(e) = catalog::upsert_announcement(db, &announcement, "builtin") {
                log::warn!("failed to seed builtin '{}' into catalog: {e}", bundle.slug);
            }
        }

        // An earlier version of this built-in (a previous build's manifest)
        // means a course on this profile already uses it: bring it up to the
        // current manifest so lessons naming it keep resolving. The stale
        // row is pruned below.
        let earlier_version = parsed.as_ref().is_some_and(|m| {
            registry::installed_versions(db, &m.id)
                .map(|versions| versions.iter().any(|p| p.plugin_cid != cid))
                .unwrap_or(false)
        });
        let scope = parsed
            .as_ref()
            .map(|m| m.scope)
            .unwrap_or(PluginScope::Global);
        let present = matches!(registry::get_installed(db, &cid), Ok(Some(_)));
        // An update whose screen is not downloaded yet: the earlier version
        // keeps serving (it is not pruned below) until the download finishes
        // and `registry::apply_screen_update` swaps it.
        if earlier_version && !present {
            let screens = parsed
                .as_ref()
                .map(registry::builtin_screen_files)
                .unwrap_or_default();
            if !screens.iter().all(|file| store.has(file)) {
                if let Some(m) = &parsed {
                    if let Ok(versions) = registry::installed_versions(db, &m.id) {
                        keep_cids.extend(versions.into_iter().map(|p| p.plugin_cid));
                    }
                }
                log::info!(
                    "builtin '{}': update waits for its screen download",
                    bundle.slug
                );
                continue;
            }
        }
        if scope == PluginScope::Course && !present && !earlier_version {
            log::debug!(
                "builtin plugin '{}' installs when a course first uses it",
                bundle.slug
            );
            continue;
        }
        if present && !refresh && plugins_dir.join(&cid).is_dir() {
            if scope == PluginScope::Global {
                stats.installed += 1;
            }
            continue;
        }

        match registry::install_builtin(db, plugins_dir, store, bundle) {
            Ok(plugin) => {
                if scope == PluginScope::Global {
                    stats.installed += 1;
                }
                log::info!(
                    "builtin plugin ready: {} v{} ({})",
                    plugin.name,
                    plugin.version,
                    plugin.plugin_cid
                );
            }
            Err(e) => {
                stats.failed += 1;
                log::warn!("builtin plugin '{}' failed to install: {e}", bundle.slug);
            }
        }
    }

    // Prune stale builtin rows. When a builtin's manifest changes, its CID
    // changes, so the previous row lingers as a duplicate (old bundle, no
    // longer shipped). Drop any source='builtin' install whose CID isn't a
    // current builtin CID. Course-scoped installs survive (their CID is in
    // `keep_cids`); community plugins (other sources) are never touched.
    if !keep_cids.is_empty() {
        match registry::prune_builtins_except(db, plugins_dir, &keep_cids) {
            Ok(n) if n > 0 => log::info!("pruned {n} stale builtin plugin(s)"),
            Ok(_) => {}
            Err(e) => log::warn!("failed to prune stale builtins: {e}"),
        }
        match catalog::prune_builtins_except(db, &keep_cids) {
            Ok(n) if n > 0 => log::info!("dropped {n} stale builtin catalog row(s)"),
            Ok(_) => {}
            Err(e) => log::warn!("failed to prune stale builtin catalog rows: {e}"),
        }
    }

    if refresh && stats.failed == 0 {
        if let Err(e) = record_refreshed_build(db, build) {
            log::warn!("failed to record builtin plugin refresh: {e}");
        }
    }

    stats
}

/// Device-scoped `app_settings` key holding the [`BUILD_ID`] that last
/// refreshed this profile's installed builtins. Internal, so it is not in the
/// settings registry.
const REFRESHED_BUILD_KEY: &str = "plugins.builtin_refreshed_build";

fn refreshed_build(db: &Database) -> Option<String> {
    db.conn()
        .query_row(
            "SELECT value FROM app_settings WHERE key = ?1",
            [REFRESHED_BUILD_KEY],
            |row| row.get(0),
        )
        .ok()
}

fn record_refreshed_build(db: &Database, build: &str) -> Result<(), String> {
    db.conn()
        .execute(
            "INSERT INTO app_settings (key, value, scope, updated_at) \
             VALUES (?1, ?2, 'device', datetime('now')) \
             ON CONFLICT(key) DO UPDATE SET \
               value = excluded.value, scope = 'device', updated_at = excluded.updated_at",
            [REFRESHED_BUILD_KEY, build],
        )
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plugins::verifier;
    use tempfile::TempDir;

    fn store() -> &'static DeviceStore {
        crate::plugins::files::test_store()
    }

    /// Put other bytes at an installed file's path. Downloaded screen files
    /// are read-only links into the device store, so the link is replaced.
    fn replace_file(path: &Path, bytes: &[u8]) {
        let _ = std::fs::remove_file(path);
        std::fs::write(path, bytes).unwrap();
    }

    fn test_db() -> Database {
        let db = Database::open_in_memory().expect("db");
        db.run_migrations().expect("migrations");
        db
    }

    #[test]
    fn install_all_installs_global_builtins_without_failures() {
        let db = test_db();
        let dir = TempDir::new().unwrap();

        let stats = install_all(&db, dir.path(), store());
        assert_eq!(stats.failed, 0, "no builtin should fail to install");
        // Startup installs only global-scoped builtins; everything else
        // waits for a course that uses it.
        let global_count = BUILTIN_PLUGINS
            .iter()
            .filter(|b| {
                manifest::parse_and_validate(b.manifest_json)
                    .map(|m| matches!(m.scope, crate::domain::plugin::PluginScope::Global))
                    .unwrap_or(true)
            })
            .count();
        assert_eq!(stats.installed, global_count);
        let on_disk = std::fs::read_dir(dir.path()).unwrap().count();
        assert_eq!(
            on_disk, 1,
            "only MCQ takes up space before a course needs more"
        );
    }

    /// The bundled editor is 0.1.x: a lesson pinned to 0.1 finds it, one
    /// pinned to an earlier 0.0 release does not (before 1.0 the minor
    /// version is the breaking one, as for installed plugins).
    #[test]
    fn a_bundled_0_1_plugin_serves_0_1_lessons_only() {
        let editor = bundle_ref(&EDITOR_JS_BUNDLE).unwrap();
        assert!(editor.min_version.starts_with("0.1."));
        let wants = |min: &str| find_bundle_for(&PluginRef::new(&editor.plugin_id, min));
        assert!(wants("0.1.0").is_some());
        assert!(wants("0.0.1").is_none());
    }

    /// A lesson authored against the previous build's editor, whose
    /// manifest said something else (so its CID differed), still plays once
    /// the app updates: startup brings the installed editor up to the
    /// current manifest, and the lesson's name + minimum version resolves to
    /// it.
    #[test]
    fn a_builtin_manifest_edit_leaves_an_existing_lesson_playable() {
        let db = test_db();
        let dir = TempDir::new().unwrap();

        let mut old: serde_json::Value =
            serde_json::from_slice(EDITOR_JS_BUNDLE.manifest_json).unwrap();
        old["description"] = "An older description".into();
        old["version"] = "0.1.0".into();
        let old_manifest: &'static [u8] = Box::leak(serde_json::to_vec(&old).unwrap().into());
        let previous_build = BuiltinBundle {
            manifest_json: old_manifest,
            ..EDITOR_JS_BUNDLE
        };
        let old_cid = verifier::compute_plugin_cid(old_manifest);
        let current_cid = verifier::compute_plugin_cid(EDITOR_JS_BUNDLE.manifest_json);
        assert_ne!(old_cid, current_cid);
        registry::install_builtin(
            &db,
            dir.path(),
            crate::plugins::files::test_store(),
            &previous_build,
        )
        .unwrap();

        let c = db.conn();
        c.execute(
            "INSERT INTO courses (id, title, author_address) VALUES ('c1', 'JS', 'addr')",
            [],
        )
        .unwrap();
        c.execute(
            "INSERT INTO course_chapters (id, course_id, title, position) VALUES ('ch1', 'c1', 'One', 0)",
            [],
        )
        .unwrap();
        c.execute(
            "INSERT INTO course_elements (id, chapter_id, title, element_type, position, plugin_id, plugin_min_version) \
             VALUES ('el1', 'ch1', 'Double it', 'plugin', 0, ?1, '0.1.0')",
            [old["id"].as_str().unwrap()],
        )
        .unwrap();

        install_all_for_build(&db, dir.path(), store(), "next-build");

        let lesson = &registry::course_plugin_refs(&db, "c1").unwrap()[0];
        let plays = registry::resolve(&db, lesson)
            .unwrap()
            .expect("lesson still plays");
        assert_eq!(plays.plugin_cid, current_cid);
        assert!(registry::get_installed(&db, &old_cid).unwrap().is_none());
    }

    #[test]
    fn mcq_is_the_only_builtin_installed_by_default() {
        let global: Vec<&str> = BUILTIN_PLUGINS
            .iter()
            .filter(|b| {
                manifest::parse_and_validate(b.manifest_json).unwrap().scope
                    == crate::domain::plugin::PluginScope::Global
            })
            .map(|b| b.slug)
            .collect();
        assert_eq!(global, ["mcq"]);
    }

    #[test]
    fn every_builtin_supports_every_platform() {
        for bundle in BUILTIN_PLUGINS {
            let mut platforms = manifest::parse_and_validate(bundle.manifest_json)
                .unwrap()
                .platforms;
            platforms.sort();
            assert_eq!(
                platforms,
                ["android", "ios", "linux", "macos", "windows"],
                "{} must run everywhere the app does",
                bundle.slug
            );
        }
    }

    #[test]
    fn a_startup_with_a_new_build_refreshes_installed_course_plugins() {
        let db = test_db();
        let dir = TempDir::new().unwrap();
        install_all_for_build(&db, dir.path(), store(), "build-1");

        let listed = catalog::list_catalog(&db).unwrap();
        assert_eq!(listed.len(), BUILTIN_PLUGINS.len());

        let cid = verifier::compute_plugin_cid(IRL_REVIEW_BUNDLE.manifest_json);
        assert!(registry::get_installed(&db, &cid).unwrap().is_none());

        registry::install_builtin(
            &db,
            dir.path(),
            crate::plugins::files::test_store(),
            &IRL_REVIEW_BUNDLE,
        )
        .unwrap();
        let page = dir.path().join(&cid).join("ui/index.html");
        replace_file(&page, b"stale");
        let stats = install_all_for_build(&db, dir.path(), store(), "build-2");
        assert_eq!(stats.failed, 0);
        assert_ne!(std::fs::read(&page).unwrap(), b"stale");
        assert!(registry::get_installed(&db, &cid).unwrap().is_some());
    }

    #[test]
    fn install_all_refreshes_installed_course_builtins_but_installs_none() {
        let db = test_db();
        let dir = TempDir::new().unwrap();
        registry::install_builtin(
            &db,
            dir.path(),
            crate::plugins::files::test_store(),
            &EDITOR_JS_BUNDLE,
        )
        .expect("install js editor");
        let js_cid = verifier::compute_plugin_cid(EDITOR_JS_BUNDLE.manifest_json);
        let ts_cid = verifier::compute_plugin_cid(EDITOR_TS_BUNDLE.manifest_json);

        // An app update ships new UI bytes under the same manifest (same CID):
        // simulate the stale on-disk copy from the previous version.
        let style = dir.path().join(&js_cid).join("ui/style.css");
        replace_file(&style, b"/* stale */");

        let stats = install_all(&db, dir.path(), store());
        assert_eq!(stats.failed, 0);
        let shipped = std::fs::read(
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../plugins/builtin/editor-javascript/ui/style.css"),
        )
        .unwrap();
        assert_eq!(
            std::fs::read(&style).unwrap(),
            shipped,
            "stale UI file refreshed"
        );
        // A course-scoped builtin that was never installed stays uninstalled.
        assert!(registry::get_installed(&db, &ts_cid).unwrap().is_none());
    }

    #[test]
    fn a_second_startup_with_the_same_build_writes_no_plugin_files() {
        let db = test_db();
        let dir = TempDir::new().unwrap();
        install_all_for_build(&db, dir.path(), store(), "build-1");
        registry::install_builtin(
            &db,
            dir.path(),
            crate::plugins::files::test_store(),
            &EDITOR_JS_BUNDLE,
        )
        .unwrap();
        let cid = verifier::compute_plugin_cid(EDITOR_JS_BUNDLE.manifest_json);
        let course_page = dir.path().join(&cid).join("ui/style.css");
        let mcq_cid = mcq_plugin_cid();
        let mcq_page = dir.path().join(&mcq_cid).join(MCQ_BUNDLE.ui_files[0].0);
        replace_file(&course_page, b"untouched");
        replace_file(&mcq_page, b"untouched");

        let stats = install_all_for_build(&db, dir.path(), store(), "build-1");

        assert_eq!(stats.failed, 0);
        assert_eq!(std::fs::read(&course_page).unwrap(), b"untouched");
        assert_eq!(std::fs::read(&mcq_page).unwrap(), b"untouched");
    }

    #[test]
    fn startup_drops_catalog_rows_for_builtins_this_build_no_longer_ships() {
        let db = test_db();
        let dir = TempDir::new().unwrap();
        let mcq = manifest::parse_and_validate(MCQ_BUNDLE.manifest_json).unwrap();
        let old = catalog::announcement_from_manifest("old-builtin-cid", &mcq, CATALOG_EPOCH);
        catalog::upsert_announcement(&db, &old, "builtin").unwrap();
        let community = catalog::announcement_from_manifest("community-cid", &mcq, CATALOG_EPOCH);
        catalog::upsert_announcement(&db, &community, "gossip").unwrap();

        install_all(&db, dir.path(), store());

        assert!(catalog::get_entry(&db, "old-builtin-cid")
            .unwrap()
            .is_none());
        assert!(catalog::get_entry(&db, "community-cid").unwrap().is_some());
        assert_eq!(
            catalog::list_catalog(&db).unwrap().len(),
            BUILTIN_PLUGINS.len() + 1
        );
    }

    #[test]
    fn editors_collection_records_editor_deps() {
        let db = test_db();
        let dir = TempDir::new().unwrap();

        // The `editors` collection declares the four language editors as
        // dependencies, so install them first (dependency resolution at install
        // time requires the dependencies to already be present), then the
        // collection, and assert the edges exist.
        for bundle in [
            EDITOR_JS_BUNDLE,
            EDITOR_TS_BUNDLE,
            EDITOR_CPP_BUNDLE,
            EDITOR_PYTHON_BUNDLE,
            EDITORS_BUNDLE,
        ] {
            registry::install_builtin(
                &db,
                dir.path(),
                crate::plugins::files::test_store(),
                &bundle,
            )
            .expect("install builtin");
        }

        let collection_cid = verifier::compute_plugin_cid(EDITORS_BUNDLE.manifest_json);
        let mut dep_names: Vec<String> = registry::list_dependencies(&db, &collection_cid)
            .unwrap()
            .into_iter()
            .map(|p| p.name)
            .collect();
        dep_names.sort();
        assert_eq!(
            dep_names,
            vec![
                "Code Editor: C++",
                "Code Editor: JavaScript",
                "Code Editor: Python",
                "Code Editor: TypeScript",
            ]
        );

        // Reverse edge: an editor reports the collection as a dependent, so a
        // user-facing uninstall of it would be refused while the collection is
        // installed.
        let js_cid = verifier::compute_plugin_cid(EDITOR_JS_BUNDLE.manifest_json);
        let dependents = registry::list_dependents(&db, &js_cid).unwrap();
        assert!(dependents.iter().any(|p| p.plugin_cid == collection_cid));
    }

    /// End-to-end wiring of the graded-submission path, minus the Tauri
    /// `AppState`: install the JavaScript editor builtin, load its grader the
    /// way `plugin_submit_and_grade` does (from the binary, hash-checked
    /// against the manifest), then grade a correct and a wrong
    /// submission through the real Wasmtime sandbox and assert the scores.
    #[cfg(grader)]
    #[test]
    fn editor_js_install_to_grade_wiring() {
        use crate::plugins::wasm_runtime::{GraderBudgets, GraderRuntime};

        let db = test_db();
        let dir = TempDir::new().unwrap();
        registry::install_builtin(
            &db,
            dir.path(),
            crate::plugins::files::test_store(),
            &EDITOR_JS_BUNDLE,
        )
        .expect("install js editor");

        let cid = verifier::compute_plugin_cid(EDITOR_JS_BUNDLE.manifest_json);
        let installed = registry::get_installed(&db, &cid)
            .unwrap()
            .expect("installed record");
        let manifest = registry::get_manifest(&db, &cid).unwrap();
        let grader_cid = manifest.grader.expect("editor has grader").cid;

        // A built-in's grader stays in the binary: nothing executable is
        // written into its plugin directory.
        let bundle_dir = Path::new(&installed.install_path);
        let wasm_files: Vec<_> = std::fs::read_dir(bundle_dir)
            .unwrap()
            .flatten()
            .filter(|e| e.path().extension().is_some_and(|x| x == "wasm"))
            .collect();
        assert!(
            wasm_files.is_empty(),
            "grader written to disk: {wasm_files:?}"
        );

        // Grading loads the embedded bytes, checked against the manifest.
        let wasm = registry::load_grader(bundle_dir, &cid, &grader_cid).expect("load grader");
        assert_eq!(&*wasm, EDITOR_JS_BUNDLE.grader_wasm.unwrap());

        // The demo "double the number" challenge: one visible + hidden tests.
        let content = serde_json::json!({
            "tests": [{ "name": "example", "stdin": "4", "expected_stdout": "8" }],
            "grader_private": { "tests": [
                { "name": "zero", "stdin": "0", "expected_stdout": "0" },
                { "name": "negative", "stdin": "-5", "expected_stdout": "-10" },
            ]}
        });
        let runtime = GraderRuntime::new().expect("runtime");
        let grade = |source: &str| {
            let input = serde_json::to_vec(&serde_json::json!({
                "version": "1",
                "content": content,
                "submission": { "source": source },
            }))
            .unwrap();
            runtime
                .grade(&grader_cid, &wasm, None, &input, GraderBudgets::default())
                .expect("grade")
                .score
        };

        // Correct solution passes every visible + hidden test.
        assert_eq!(
            grade("const n = Number(readLine()); console.log(n * 2);"),
            1.0
        );
        // A wrong solution scores below the credential threshold (0.7).
        assert!(grade("const n = Number(readLine()); console.log(n + 1);") < 0.7);
    }

    /// Grades every Language Lab activity through the installed bundle's
    /// grader in the real Wasmtime sandbox: right answers score 1.0, wrong
    /// ones score lower, and read-aloud (instructor-reviewed) is refused.
    #[cfg(grader)]
    #[test]
    fn language_lab_grades_each_activity_through_the_runtime() {
        use crate::plugins::wasm_runtime::{GraderBudgets, GraderRuntime};
        use serde_json::json;

        let db = test_db();
        let dir = TempDir::new().unwrap();
        registry::install_builtin(
            &db,
            dir.path(),
            crate::plugins::files::test_store(),
            &LANGUAGE_LAB_BUNDLE,
        )
        .expect("install language lab");
        let cid = verifier::compute_plugin_cid(LANGUAGE_LAB_BUNDLE.manifest_json);
        let installed = registry::get_installed(&db, &cid)
            .unwrap()
            .expect("installed record");
        let grader_cid = registry::get_manifest(&db, &cid)
            .unwrap()
            .grader
            .expect("language lab has a grader")
            .cid;
        let wasm = registry::load_grader(Path::new(&installed.install_path), &cid, &grader_cid)
            .expect("load grader");

        let runtime = GraderRuntime::new().expect("runtime");
        let grade = |content: &serde_json::Value, submission: serde_json::Value| {
            let input = serde_json::to_vec(&json!({
                "version": "1",
                "content": content,
                "submission": submission,
            }))
            .unwrap();
            runtime
                .grade(&grader_cid, &wasm, None, &input, GraderBudgets::default())
                .expect("grade")
        };

        let dictation = json!({
            "activity": "dictation",
            "items": [{ "text": "Good morning." }, { "text": "I drink tea every day." }],
        });
        assert_eq!(
            grade(
                &dictation,
                json!({ "answers": ["good morning", "I drink tea every day"] })
            )
            .score,
            1.0
        );
        let partial = grade(
            &dictation,
            json!({ "answers": ["Good morning", "I drinks tea"] }),
        );
        assert!(partial.score < 1.0 && partial.score > 0.0);

        let reading = json!({
            "activity": "reading",
            "passage": "My name is Priya. I live in Pune.",
            "glossary": { "live": "रहना" },
            "questions": [
                { "prompt": "Where does Priya live?", "options": ["Delhi", "Pune"] },
                { "prompt": "What is her name?", "options": ["Priya", "Asha"] },
            ],
            "grader_private": { "answers": [1, 0] },
        });
        assert_eq!(grade(&reading, json!({ "selected": [1, 0] })).score, 1.0);
        assert_eq!(grade(&reading, json!({ "selected": [0, 0] })).score, 0.5);

        let writing = json!({
            "activity": "writing",
            "items": [{ "prompt_hi": "मेरे पास एक छाता है।" }],
            "grader_private": { "items": [{ "accept": ["I have an umbrella."], "require": ["umbrella"] }] },
        });
        assert_eq!(
            grade(&writing, json!({ "answers": ["I have an umbrella."] })).score,
            1.0
        );
        let wrong = grade(&writing, json!({ "answers": ["i have a umbrella"] }));
        assert!(
            wrong.score < 0.7,
            "a/an + capital + full stop errors: {}",
            wrong.score
        );

        let builder = json!({
            "activity": "builder",
            "items": [{ "tiles": ["rice.", "I", "eat"] }],
            "grader_private": { "items": [{ "answer": "I eat rice." }] },
        });
        assert_eq!(grade(&builder, json!({ "orders": [[1, 2, 0]] })).score, 1.0);
        assert_eq!(grade(&builder, json!({ "orders": [[0, 2, 1]] })).score, 0.0);

        let read_aloud = json!({ "activity": "read_aloud", "items": [{ "text": "Hello." }] });
        let refused = grade(&read_aloud, json!({}));
        assert_eq!(refused.score, 0.0);
        assert!(refused.details["error"].is_string());
    }

    /// Only MCQ's screen is in the binary. Every other built-in's screen is
    /// indexed by hash and downloaded, and no source file embeds a non-MCQ
    /// `ui/` file.
    #[test]
    fn only_mcq_embeds_its_screen() {
        for bundle in BUILTIN_PLUGINS {
            let m = manifest::parse_and_validate(bundle.manifest_json).unwrap();
            if bundle.slug == "mcq" {
                assert!(!bundle.ui_files.is_empty());
                assert_eq!(registry::builtin_screen_files(&m).len(), 0);
            } else {
                assert!(
                    bundle.ui_files.is_empty(),
                    "{} embeds its screen",
                    bundle.slug
                );
                assert!(
                    !registry::builtin_screen_files(&m).is_empty(),
                    "{} has no indexed screen",
                    bundle.slug
                );
            }
        }
        let source = include_str!("builtins.rs");
        for line in source.lines().filter(|l| l.contains("include_bytes!(")) {
            if line.contains("/ui/") {
                assert!(
                    line.contains("/builtin/mcq/ui/"),
                    "embedded screen file: {line}"
                );
            }
        }
    }

    /// Installing a course plugin on a fresh device fetches its screen into
    /// the device store (from the source tree in a debug build) and links
    /// it into the profile; the plugin then grades from the binary.
    #[cfg(grader)]
    #[tokio::test]
    async fn installing_an_editor_on_a_fresh_profile_fetches_its_screen_and_grades() {
        use crate::plugins::files::{fetch_files, ResolverSources};
        use crate::plugins::wasm_runtime::{GraderBudgets, GraderRuntime};

        let device = TempDir::new().unwrap();
        let fresh = DeviceStore::open(device.path()).unwrap();
        let m = manifest::parse_and_validate(EDITOR_JS_BUNDLE.manifest_json).unwrap();
        let screens = registry::builtin_screen_files(&m);
        assert!(screens.iter().all(|f| !fresh.has(f)));

        let db = test_db();
        let dir = TempDir::new().unwrap();
        let refused = registry::install_builtin(&db, dir.path(), &fresh, &EDITOR_JS_BUNDLE);
        assert!(refused.is_err(), "nothing to link before the fetch");

        let report = fetch_files(&fresh, &screens, &ResolverSources::new(None))
            .await
            .expect("fetch screen");
        assert_eq!(report.fetched + report.skipped, screens.len());
        assert!(report.fetched > 0);
        let installed =
            registry::install_builtin(&db, dir.path(), &fresh, &EDITOR_JS_BUNDLE).unwrap();
        let root = Path::new(&installed.install_path);
        for file in &screens {
            let bytes = std::fs::read(root.join(&file.path)).unwrap();
            assert_eq!(blake3::hash(&bytes).to_hex().as_str(), file.blake3);
        }

        let grader_cid = m.grader.unwrap().cid;
        let wasm = registry::load_grader(root, &installed.plugin_cid, &grader_cid).unwrap();
        let input = serde_json::to_vec(&serde_json::json!({
            "version": "1",
            "content": { "tests": [{ "name": "t", "stdin": "4", "expected_stdout": "8" }] },
            "submission": { "source": "console.log(Number(readLine()) * 2);" },
        }))
        .unwrap();
        let grade = GraderRuntime::new()
            .unwrap()
            .grade(&grader_cid, &wasm, None, &input, GraderBudgets::default())
            .unwrap();
        assert_eq!(grade.score, 1.0);
    }

    fn bundle(slug: &str) -> &'static BuiltinBundle<'static> {
        BUILTIN_PLUGINS.iter().find(|b| b.slug == slug).unwrap()
    }

    fn screens(slug: &str) -> Vec<&'static crate::plugins::screen_index::ScreenFile> {
        let m = manifest::parse_and_validate(bundle(slug).manifest_json).unwrap();
        registry::builtin_screen_files(&m)
    }

    fn source_bytes(file: &crate::plugins::screen_index::ScreenFile) -> Vec<u8> {
        std::fs::read(
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../plugins/builtin")
                .join(&file.slug)
                .join(&file.path),
        )
        .unwrap()
    }

    fn installed(db: &Database, cid: &str) -> crate::domain::plugin::InstalledPlugin {
        registry::get_installed(db, cid).unwrap().unwrap()
    }

    #[test]
    fn a_moved_data_directory_keeps_installed_screens_playable() {
        use registry::ScreenState;
        let db = test_db();
        let dir = TempDir::new().unwrap();
        let b = bundle("irl-review");
        let cid = verifier::compute_plugin_cid(b.manifest_json);
        registry::install_builtin(&db, dir.path(), store(), b).unwrap();

        // iOS reinstalled the app: the container the row recorded is gone.
        db.conn()
            .execute(
                "UPDATE plugin_installed SET install_path = ?1 WHERE plugin_cid = ?2",
                rusqlite::params![format!("/gone/plugins/{cid}"), cid],
            )
            .unwrap();
        assert_eq!(
            registry::screen_state(&installed(&db, &cid)),
            ScreenState::Missing
        );

        install_all(&db, dir.path(), store());
        let row = installed(&db, &cid);
        assert_eq!(Path::new(&row.install_path), dir.path().join(&cid));
        assert_eq!(registry::screen_state(&row), ScreenState::Current);
    }

    #[test]
    fn an_update_keeps_the_old_screen_until_every_file_verifies_then_swaps_at_once() {
        use registry::ScreenState;
        let db = test_db();
        let dir = TempDir::new().unwrap();
        let b = bundle("irl-review");
        let cid = verifier::compute_plugin_cid(b.manifest_json);
        registry::install_builtin(&db, dir.path(), store(), b).unwrap();
        assert_eq!(
            registry::screen_state(&installed(&db, &cid)),
            ScreenState::Current
        );

        // What an earlier build installed: another screen at the same paths.
        let files = screens("irl-review");
        let page = dir.path().join(&cid).join(&files[0].path);
        replace_file(&page, b"earlier screen");
        std::fs::write(
            dir.path().join(&cid).join(registry::SCREEN_MARKER_FILENAME),
            "earlier",
        )
        .unwrap();
        assert_eq!(
            registry::screen_state(&installed(&db, &cid)),
            ScreenState::Old
        );

        // Every file but one downloaded: the earlier screen still serves.
        let root = TempDir::new().unwrap();
        let partial = DeviceStore::open(root.path()).unwrap();
        partial.fill_from_source(&files[1..]);
        assert!(!registry::apply_screen_update(&db, dir.path(), &partial, b, None).unwrap());
        assert_eq!(std::fs::read(&page).unwrap(), b"earlier screen");
        assert_eq!(
            registry::screen_state(&installed(&db, &cid)),
            ScreenState::Old
        );

        // The last file verified: this build's screen replaces it.
        partial.fill_from_source(&files[..1]);
        assert!(registry::apply_screen_update(&db, dir.path(), &partial, b, None).unwrap());
        assert_eq!(std::fs::read(&page).unwrap(), source_bytes(files[0]));
        assert_eq!(
            registry::screen_state(&installed(&db, &cid)),
            ScreenState::Current
        );
    }

    #[test]
    fn an_earlier_version_serves_until_its_update_downloads_and_is_then_replaced() {
        use registry::ScreenState;
        let db = test_db();
        let dir = TempDir::new().unwrap();
        let b = bundle("irl-review");
        let cid = verifier::compute_plugin_cid(b.manifest_json);
        registry::install_builtin(&db, dir.path(), store(), b).unwrap();
        // Re-label the install as an earlier build's manifest.
        let earlier_path = dir.path().join("earlier");
        std::fs::rename(dir.path().join(&cid), &earlier_path).unwrap();
        db.conn()
            .execute(
                "UPDATE plugin_installed SET plugin_cid = 'earlier', install_path = ?1 WHERE plugin_cid = ?2",
                rusqlite::params![earlier_path.to_string_lossy(), cid],
            )
            .unwrap();
        assert_eq!(
            registry::screen_state(&installed(&db, "earlier")),
            ScreenState::Old
        );

        // A new build starts with nothing downloaded: no failure, nothing
        // pruned, the earlier version keeps serving.
        let root = TempDir::new().unwrap();
        let empty = DeviceStore::open(root.path()).unwrap();
        let stats = install_all_for_build(&db, dir.path(), &empty, "next-build");
        assert_eq!(stats.failed, 0);
        assert!(registry::get_installed(&db, "earlier").unwrap().is_some());
        assert!(registry::get_installed(&db, &cid).unwrap().is_none());
        assert!(earlier_path
            .join(registry::SCREEN_MARKER_FILENAME)
            .is_file());

        // Downloaded: the current version is installed and the earlier one
        // removed in the same step.
        empty.fill_from_source(&screens("irl-review"));
        assert!(registry::apply_screen_update(&db, dir.path(), &empty, b, None).unwrap());
        assert_eq!(
            registry::screen_state(&installed(&db, &cid)),
            ScreenState::Current
        );
        assert!(registry::get_installed(&db, "earlier").unwrap().is_none());
        assert!(!earlier_path.exists());
    }

    /// Grades Chart Maker's match-the-graph challenge through the installed
    /// bundle's grader in the real Wasmtime sandbox, with the configuration
    /// its author editor writes and the submission its screen sends.
    #[cfg(grader)]
    #[test]
    fn chart_maker_grades_a_challenge_through_the_runtime() {
        use crate::plugins::wasm_runtime::{GraderBudgets, GraderRuntime};
        use serde_json::json;

        let db = test_db();
        let dir = TempDir::new().unwrap();
        registry::install_builtin(&db, dir.path(), store(), &CHART_MAKER_BUNDLE)
            .expect("install chart maker");
        let cid = verifier::compute_plugin_cid(CHART_MAKER_BUNDLE.manifest_json);
        let installed = registry::get_installed(&db, &cid)
            .unwrap()
            .expect("installed record");
        let grader_cid = registry::get_manifest(&db, &cid)
            .unwrap()
            .grader
            .expect("chart maker has a grader")
            .cid;
        let wasm = registry::load_grader(Path::new(&installed.install_path), &cid, &grader_cid)
            .expect("load grader");

        let runtime = GraderRuntime::new().expect("runtime");
        let grade = |content: &serde_json::Value, expression: &str| {
            let input = serde_json::to_vec(&json!({
                "version": "1",
                "content": content,
                "submission": { "expression": expression },
            }))
            .unwrap();
            runtime
                .grade(&grader_cid, &wasm, None, &input, GraderBudgets::default())
                .expect("grade")
                .score
        };

        let challenge = json!({
            "functions": ["x"],
            "x_min": -5,
            "x_max": 5,
            "y_min": -3,
            "y_max": 3,
            "angle": "rad",
            "mode_lock": "normal",
            "target": "2sin(x)",
        });
        assert_eq!(grade(&challenge, "sin(x)+sin(x)"), 1.0);
        assert_eq!(grade(&challenge, "sin(x)"), 0.0);

        // A challenge set in degrees is graded in degrees.
        let degrees = json!({ "angle": "deg", "target": "sin(x)" });
        assert_eq!(grade(&degrees, "cos(90-x)"), 1.0);
        assert_eq!(grade(&degrees, "cos(x)"), 0.0);
    }

    /// A catalog row for a built-in carries its manifest id, so a link can
    /// name the plugin across versions; anything else has none.
    #[test]
    fn a_builtin_cid_maps_to_its_manifest_id() {
        let cid = verifier::compute_plugin_cid(CHART_MAKER_BUNDLE.manifest_json);
        let id = manifest::parse_and_validate(CHART_MAKER_BUNDLE.manifest_json)
            .unwrap()
            .id;
        assert_eq!(builtin_plugin_id(&cid).as_deref(), Some(id.as_str()));
        assert!(id.ends_with("#chart-maker"));
        assert_eq!(builtin_plugin_id(&"0".repeat(64)), None);
    }

    /// Every file under `plugins/builtin/chart-maker/ui/` (except tests) is in
    /// the screen index, nothing of its screen is embedded, and the manifest
    /// names the committed grader wasm.
    #[test]
    fn chart_maker_indexes_every_ui_file_and_embeds_only_its_grader() {
        let ui_dir =
            Path::new(env!("CARGO_MANIFEST_DIR")).join("../plugins/builtin/chart-maker/ui");
        let mut on_disk: Vec<String> = std::fs::read_dir(ui_dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|n| !n.contains(".test.") && !n.starts_with('.'))
            .map(|n| format!("ui/{n}"))
            .collect();
        on_disk.sort();
        let mut indexed: Vec<String> = screens("chart-maker")
            .iter()
            .map(|f| f.path.clone())
            .filter(|p| p.starts_with("ui/"))
            .collect();
        indexed.sort();
        assert_eq!(indexed, on_disk);
        assert!(CHART_MAKER_BUNDLE.ui_files.is_empty());

        let manifest = manifest::parse_and_validate(CHART_MAKER_BUNDLE.manifest_json).unwrap();
        assert!(manifest.authoring);
        assert_eq!(manifest.scope, crate::domain::plugin::PluginScope::Course);
        let grader = manifest.grader.expect("chart maker has a grader");
        let wasm = CHART_MAKER_BUNDLE.grader_wasm.expect("grader embedded");
        assert_eq!(grader.cid, blake3::hash(wasm).to_hex().to_string());
        assert_eq!(grader.blake3, grader.cid);
    }
}
