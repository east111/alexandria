//! When a course plugin's downloaded screen stays on the device.
//!
//! A built-in course plugin keeps its screen files while, on this profile:
//!
//! - an enrolment that is not dropped names it in one of its course's lessons;
//! - a course this profile authored names it, unless the course is an example
//!   course nobody has edited since it was imported;
//! - an assessment attempt that has not ended uses a bank item that names it;
//! - an instructor review of a submission made with it is still pending; or
//! - a hosted attempt holds it ([`hold`]) until the attempt closes.
//!
//! A plugin another kept plugin depends on is kept too. [`release_unused`]
//! removes the screen files of every other installed built-in from the
//! profile's plugin directory. Its row, settings, consent and compiled grader
//! stay, so the next lesson that needs it downloads the screen again (see
//! [`screen_present`]). The device store then deletes every stored file no
//! profile links any more ([`DeviceStore::collect_garbage`]).

use std::collections::BTreeSet;
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;

use crate::db::Database;
use crate::domain::plugin::{InstalledPlugin, PluginScope};
use crate::plugins::files::DeviceStore;
use crate::plugins::{manifest, registry};

/// A stored file younger than this is not collected, so a screen fetched
/// moments ago survives until the install that wanted it links it.
pub const STORE_GRACE: Duration = Duration::from_secs(10 * 60);

/// Plugins a hosted attempt in progress needs (by manifest id). Hosted
/// attempts live on the service, not in the profile's database.
static HELD: Mutex<BTreeSet<String>> = Mutex::new(BTreeSet::new());

/// Keep `plugin_id` while a hosted attempt uses it.
pub fn hold(plugin_id: &str) {
    HELD.lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(plugin_id.to_string());
}

/// The hosted attempt ended: its plugins are no longer held.
pub fn release_holds() {
    HELD.lock().unwrap_or_else(|e| e.into_inner()).clear();
}

/// The manifest ids this profile keeps, dependencies included.
pub fn kept_plugins(db: &Database) -> Result<BTreeSet<String>, String> {
    let conn = db.conn();
    let mut kept = BTreeSet::new();
    let mut collect = |sql: &str| -> Result<(), String> {
        let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        for id in rows {
            let id = id.map_err(|e| e.to_string())?;
            if !id.is_empty() {
                kept.insert(id);
            }
        }
        Ok(())
    };

    // Enrolled courses.
    collect(
        "SELECT DISTINCT e.plugin_id FROM course_elements e \
         JOIN course_chapters c ON c.id = e.chapter_id \
         JOIN enrollments n ON n.course_id = c.course_id \
         WHERE n.status != 'dropped' AND e.element_type = 'plugin' AND e.plugin_id IS NOT NULL",
    )?;
    // Assessment attempts that have not ended.
    collect(
        "SELECT DISTINCT i.plugin_id FROM assessment_attempts a \
         JOIN assessment_items i ON i.bank_id = a.bank_id \
         WHERE a.ended_at IS NULL AND a.graded_at IS NULL AND a.submitted_at IS NULL \
           AND i.plugin_id IS NOT NULL",
    )?;
    // Instructor reviews still waiting.
    collect("SELECT DISTINCT plugin_id FROM plugin_irl_submissions WHERE status = 'pending'")?;

    // Courses this profile authored, except untouched examples.
    let authored: Vec<String> = {
        let mut stmt = conn
            .prepare(
                "SELECT c.id FROM courses c JOIN local_identity l ON l.id = 1 \
                 WHERE c.author_address = l.stake_address",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        rows
    };
    for course_id in authored {
        if crate::example_courses::is_untouched_example(db.conn(), &course_id)? {
            continue;
        }
        for plugin_ref in registry::course_plugin_refs(db, &course_id)? {
            kept.insert(plugin_ref.plugin_id);
        }
    }

    kept.extend(
        HELD.lock()
            .unwrap_or_else(|e| e.into_inner())
            .iter()
            .cloned(),
    );

    // What a kept plugin depends on stays with it.
    let mut stack: Vec<String> = kept.iter().cloned().collect();
    while let Some(id) = stack.pop() {
        for installed in registry::installed_versions(db, &id)? {
            for dep in registry::list_dependencies(db, &installed.plugin_cid)? {
                if kept.insert(dep.plugin_id.clone()) {
                    stack.push(dep.plugin_id);
                }
            }
        }
    }
    Ok(kept)
}

/// Whether an installed plugin's screen is on disk: this build's, or a whole
/// earlier one that keeps working until the update arrives (see
/// [`registry::screen_state`]). Always true for a community plugin or MCQ.
pub fn screen_present(installed: &InstalledPlugin) -> bool {
    registry::screen_state(installed) != registry::ScreenState::Missing
}

/// What [`release_unused`] did.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct ReleaseReport {
    /// Manifest ids whose screen this profile no longer holds.
    pub released: Vec<String>,
    /// Files the device store deleted.
    pub deleted_files: usize,
}

/// Remove the screen of every installed course built-in this profile no
/// longer keeps, then delete stored files no profile links that are older
/// than `grace`.
pub fn release_unused(
    db: &Database,
    store: &DeviceStore,
    grace: Duration,
) -> Result<ReleaseReport, String> {
    let kept = kept_plugins(db)?;
    let mut report = ReleaseReport::default();
    for installed in registry::list_installed(db)? {
        if installed.source != registry::SOURCE_BUILTIN || kept.contains(&installed.plugin_id) {
            continue;
        }
        let course_scoped = manifest::parse_and_validate(installed.manifest_json.as_bytes())
            .is_ok_and(|m| m.scope == PluginScope::Course);
        if !course_scoped {
            continue;
        }
        if remove_screen(Path::new(&installed.install_path))? {
            report.released.push(installed.plugin_id);
        }
    }
    report.deleted_files = store
        .collect_garbage(grace)
        .map_err(|e| format!("plugin file store: {e}"))?;
    Ok(report)
}

/// Delete everything in a built-in's directory except its manifest and the
/// compiled grader cache. Returns whether anything was removed.
fn remove_screen(dir: &Path) -> Result<bool, String> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Ok(false);
    };
    let mut removed = false;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name == registry::MANIFEST_FILENAME
            || name.ends_with(".cwasm")
            || name.ends_with(registry::CWASM_DIGEST_SUFFIX)
        {
            continue;
        }
        let path = entry.path();
        let result = if path.is_dir() {
            std::fs::remove_dir_all(&path)
        } else {
            std::fs::remove_file(&path)
        };
        result.map_err(|e| format!("failed to remove {}: {e}", path.display()))?;
        removed = true;
    }
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::plugins::builtins::{self, BUILTIN_PLUGINS};
    use crate::plugins::identity::PluginRef;
    use crate::plugins::registry::BuiltinBundle;
    use tempfile::TempDir;

    /// One profile on a device: its database and plugin directory.
    struct Profile {
        db: Database,
        dir: TempDir,
    }

    fn profile() -> Profile {
        let db = Database::open_in_memory().unwrap();
        db.run_migrations().unwrap();
        Profile {
            db,
            dir: TempDir::new().unwrap(),
        }
    }

    fn bundle(slug: &str) -> &'static BuiltinBundle<'static> {
        BUILTIN_PLUGINS.iter().find(|b| b.slug == slug).unwrap()
    }

    /// A device store of its own holding `slug`'s screen.
    fn device_with(slug: &str) -> (TempDir, DeviceStore) {
        let root = TempDir::new().unwrap();
        let store = DeviceStore::open(root.path()).unwrap();
        store.fill_from_source(&screens(slug));
        (root, store)
    }

    fn screens(slug: &str) -> Vec<&'static crate::plugins::screen_index::ScreenFile> {
        let m = manifest::parse_and_validate(bundle(slug).manifest_json).unwrap();
        registry::builtin_screen_files(&m)
    }

    fn install(p: &Profile, store: &DeviceStore, slug: &str) -> InstalledPlugin {
        registry::install_builtin(&p.db, p.dir.path(), store, bundle(slug)).unwrap()
    }

    /// A course with one lesson using `slug`, and an active enrolment in it.
    fn enrol(p: &Profile, course: &str, slug: &str) {
        let r = builtins::bundle_ref(bundle(slug)).unwrap();
        let c = p.db.conn();
        c.execute(
            "INSERT INTO courses (id, title, author_address) VALUES (?1, ?1, 'someone')",
            [course],
        )
        .unwrap();
        c.execute(
            "INSERT INTO course_chapters (id, course_id, title, position) VALUES (?1 || '-ch', ?1, 'Ch', 0)",
            [course],
        )
        .unwrap();
        c.execute(
            "INSERT INTO course_elements (id, chapter_id, title, element_type, position, plugin_id, plugin_min_version) \
             VALUES (?1 || '-el', ?1 || '-ch', 'Lesson', 'plugin', 0, ?2, ?3)",
            rusqlite::params![course, r.plugin_id, r.min_version],
        )
        .unwrap();
        c.execute(
            "INSERT INTO enrollments (id, course_id) VALUES (?1 || '-en', ?1)",
            [course],
        )
        .unwrap();
    }

    fn leave(p: &Profile, course: &str) {
        p.db.conn()
            .execute(
                "UPDATE enrollments SET status = 'dropped' WHERE course_id = ?1",
                [course],
            )
            .unwrap();
    }

    fn release(p: &Profile, store: &DeviceStore) -> ReleaseReport {
        release_unused(&p.db, store, Duration::ZERO).unwrap()
    }

    fn stored(store: &DeviceStore, slug: &str) -> bool {
        screens(slug).iter().all(|f| store.has(f))
    }

    #[test]
    fn leaving_the_last_course_deletes_the_files_and_one_of_two_keeps_them() {
        let p = profile();
        let (_root, store) = device_with("irl-review");
        enrol(&p, "c1", "irl-review");
        enrol(&p, "c2", "irl-review");
        let installed = install(&p, &store, "irl-review");
        assert!(screen_present(&installed));

        leave(&p, "c1");
        assert!(release(&p, &store).released.is_empty());
        assert!(screen_present(&installed));
        assert!(stored(&store, "irl-review"));

        leave(&p, "c2");
        let report = release(&p, &store);
        assert_eq!(report.released, std::slice::from_ref(&installed.plugin_id));
        assert_eq!(report.deleted_files, screens("irl-review").len());
        assert!(!screen_present(&installed));
        assert!(!stored(&store, "irl-review"));
        // The row stays, with its manifest, so a later lesson downloads the
        // screen again instead of installing from nothing.
        let row = registry::get_installed(&p.db, &installed.plugin_cid).unwrap();
        assert!(row.is_some());
        assert!(Path::new(&installed.install_path)
            .join("manifest.json")
            .is_file());

        // Downloading again brings it back.
        store.fill_from_source(&screens("irl-review"));
        let again = install(&p, &store, "irl-review");
        assert!(screen_present(&again));
    }

    #[test]
    fn an_untouched_example_course_keeps_nothing_and_an_edited_one_does() {
        let p = profile();
        let conn = p.db.conn();
        conn.execute(
            "INSERT INTO local_identity (id, stake_address, payment_address) VALUES (1, 'me', 'key')",
            [],
        )
        .unwrap();
        // An imported example course: authored here, its snapshot recorded.
        let m = crate::plugins::manifest::parse_and_validate(bundle("irl-review").manifest_json)
            .unwrap();
        let course = "example-course".to_string();
        conn.execute(
            "INSERT INTO courses (id, title, author_address) VALUES (?1, 'Showcase', 'me')",
            [&course],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO course_chapters (id, course_id, title) VALUES ('ch', ?1, 'Chapter')",
            [&course],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO course_elements (id, chapter_id, title, element_type, plugin_id, plugin_min_version) \
             VALUES ('el', 'ch', 'Review', 'plugin', ?1, ?2)",
            [&m.id, &m.version],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO app_settings (key, value, scope) VALUES (?1, ?2, 'device')",
            [
                crate::example_courses::snapshot_key(&course),
                crate::example_courses::db_snapshot(conn, &course).unwrap(),
            ],
        )
        .unwrap();
        let refs: Vec<PluginRef> = registry::course_plugin_refs(&p.db, &course).unwrap();
        let used = builtins::find_bundle_for(&refs[0]).unwrap().slug;
        let id = refs[0].plugin_id.clone();

        let (_root, store) = device_with(used);
        let installed = install(&p, &store, used);
        assert!(release(&p, &store).released.contains(&id));
        assert!(!screen_present(&installed));

        p.db.conn()
            .execute(
                "UPDATE courses SET title = 'My showcase' WHERE id = ?1",
                [&course],
            )
            .unwrap();
        store.fill_from_source(&screens(used));
        let installed = install(&p, &store, used);
        assert!(release(&p, &store).released.is_empty());
        assert!(screen_present(&installed));
    }

    #[test]
    fn a_plugin_another_profile_uses_stays_on_the_device() {
        let (a, b) = (profile(), profile());
        let (_root, store) = device_with("irl-review");
        enrol(&b, "c", "irl-review");
        let in_a = install(&a, &store, "irl-review");
        let in_b = install(&b, &store, "irl-review");

        // A never enrolled: its copy goes, the device keeps B's.
        assert_eq!(
            release(&a, &store).released,
            std::slice::from_ref(&in_a.plugin_id)
        );
        assert!(!screen_present(&in_a));
        assert!(screen_present(&in_b));
        assert!(stored(&store, "irl-review"));

        leave(&b, "c");
        release(&b, &store);
        assert!(!stored(&store, "irl-review"));
    }

    #[test]
    fn a_kept_collection_keeps_what_it_depends_on_and_holds_last_until_released() {
        let p = profile();
        let root = TempDir::new().unwrap();
        let store = DeviceStore::open(root.path()).unwrap();
        for slug in [
            "editor-javascript",
            "editor-typescript",
            "editor-cpp",
            "editor-python",
            "editors",
        ] {
            store.fill_from_source(&screens(slug));
            install(&p, &store, slug);
        }
        enrol(&p, "c", "editors");
        assert!(release(&p, &store).released.is_empty());

        leave(&p, "c");
        let held = builtins::bundle_ref(bundle("editor-python"))
            .unwrap()
            .plugin_id;
        hold(&held);
        let released = release(&p, &store).released;
        release_holds();
        assert_eq!(released.len(), 4);
        assert!(!released.contains(&held));
    }

    #[test]
    fn a_pending_review_keeps_its_plugin_until_it_is_reviewed() {
        let p = profile();
        let (_root, store) = device_with("irl-review");
        let installed = install(&p, &store, "irl-review");
        p.db.conn()
            .execute(
                "INSERT INTO plugin_irl_submissions (id, plugin_id, learner_did, submission_json) \
                 VALUES ('s', ?1, 'did:key:learner', '{}')",
                [&installed.plugin_id],
            )
            .unwrap();
        assert!(release(&p, &store).released.is_empty());
        p.db.conn()
            .execute(
                "UPDATE plugin_irl_submissions SET status = 'reviewed' WHERE id = 's'",
                [],
            )
            .unwrap();
        assert_eq!(release(&p, &store).released, [installed.plugin_id]);
    }

    #[test]
    fn mcq_and_community_plugins_are_never_released() {
        let p = profile();
        let store = crate::plugins::files::test_store();
        let mcq = registry::install_builtin(
            &p.db,
            p.dir.path(),
            store,
            BUILTIN_PLUGINS.iter().find(|b| b.slug == "mcq").unwrap(),
        )
        .unwrap();
        let root = TempDir::new().unwrap();
        let own = DeviceStore::open(root.path()).unwrap();
        assert!(release_unused(&p.db, &own, Duration::ZERO)
            .unwrap()
            .released
            .is_empty());
        assert!(Path::new(&mcq.install_path).join("ui/index.html").is_file());
    }
}
