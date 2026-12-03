-- Stored data names a plugin by its manifest id (`did:key:<author>#<slug>`)
-- and the oldest version it accepts, not by the manifest hash, so a manifest
-- edit no longer orphans what pointed at the old hash. See
-- `crate::plugins::identity`. The hash stays the key of an installed bundle
-- and of a catalog entry (an exact version), and what credentials record.
--
-- Pre-launch data is disposable: hash-keyed references are dropped, not
-- translated. Bundled seeds re-bind their lessons on the next profile open.

-- Installed bundles carry their manifest id so references resolve by name.
-- Derived from the bundle's own stored manifest.
ALTER TABLE plugin_installed ADD COLUMN plugin_id TEXT NOT NULL DEFAULT '';
UPDATE plugin_installed SET plugin_id = COALESCE(json_extract(manifest_json, '$.id'), '');
CREATE INDEX idx_plugin_installed_plugin_id ON plugin_installed(plugin_id);

-- Lessons.
DROP TRIGGER package_element_no_grading_insert;
DROP TRIGGER package_element_no_grading_update;
ALTER TABLE course_elements DROP COLUMN plugin_cid;
ALTER TABLE course_elements DROP COLUMN plugin_version;
ALTER TABLE course_elements ADD COLUMN plugin_id TEXT;
ALTER TABLE course_elements ADD COLUMN plugin_min_version TEXT;
CREATE TRIGGER package_element_no_grading_insert BEFORE INSERT ON course_elements
WHEN NEW.element_type = 'package'
    AND (NEW.plugin_id IS NOT NULL OR NEW.plugin_config_cid IS NOT NULL)
BEGIN
    SELECT RAISE(ABORT, 'package_result_self_reported: a package element carries no grading configuration');
END;
CREATE TRIGGER package_element_no_grading_update BEFORE UPDATE OF element_type, plugin_id, plugin_config_cid ON course_elements
WHEN NEW.element_type = 'package'
    AND (NEW.plugin_id IS NOT NULL OR NEW.plugin_config_cid IS NOT NULL
         OR EXISTS (SELECT 1 FROM element_skill_tags WHERE element_id = NEW.id))
BEGIN
    SELECT RAISE(ABORT, 'package_result_self_reported: a package element carries no grading configuration');
END;

-- Assessment items and the probes drawn from them.
ALTER TABLE assessment_items DROP COLUMN plugin_cid;
ALTER TABLE assessment_items ADD COLUMN plugin_id TEXT;
ALTER TABLE assessment_items ADD COLUMN plugin_min_version TEXT;
ALTER TABLE assessment_probes DROP COLUMN plugin_cid;
ALTER TABLE assessment_probes ADD COLUMN plugin_id TEXT;
ALTER TABLE assessment_probes ADD COLUMN plugin_min_version TEXT;

-- Capability grants (camera, microphone, ...) follow the plugin across
-- versions; uninstalling its last version clears them.
DROP TABLE plugin_permissions;
CREATE TABLE plugin_permissions (
    plugin_id TEXT NOT NULL,
    capability TEXT NOT NULL,
    scope TEXT NOT NULL CHECK (scope IN ('once','session','always')),
    granted_at TEXT NOT NULL DEFAULT (datetime('now')),
    granted_until TEXT,                                                                  -- NULL for 'always'
    PRIMARY KEY (plugin_id, capability)
);

-- A plugin's saved per-lesson state.
DROP TABLE plugin_element_state;
CREATE TABLE plugin_element_state (
    element_id TEXT PRIMARY KEY,
    plugin_id TEXT NOT NULL,
    state_json TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Work sent to an instructor for review.
DROP INDEX idx_irl_submissions_course;
DROP INDEX idx_irl_submissions_learner;
DROP INDEX idx_irl_submissions_plugin;
DROP INDEX idx_irl_submissions_status;
DROP TABLE plugin_irl_submissions;
CREATE TABLE plugin_irl_submissions (
    id TEXT PRIMARY KEY,
    plugin_id TEXT NOT NULL,
    element_id TEXT,
    enrollment_id TEXT,
    learner_did TEXT NOT NULL,
    submission_json TEXT NOT NULL,
    skills_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL CHECK (status IN ('pending','reviewed','rejected')) DEFAULT 'pending',
    reviewer_did TEXT,
    score REAL,
    feedback TEXT,
    skill_ratings_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    reviewed_at TEXT,
    course_id TEXT
);
CREATE INDEX idx_irl_submissions_course ON plugin_irl_submissions(course_id);
CREATE INDEX idx_irl_submissions_learner ON plugin_irl_submissions(learner_did);
CREATE INDEX idx_irl_submissions_plugin ON plugin_irl_submissions(plugin_id);
CREATE INDEX idx_irl_submissions_status ON plugin_irl_submissions(status);

-- An installed bundle's dependencies, by name and the version that satisfied
-- each at install time; they resolve like any other reference.
DROP INDEX idx_plugin_dependencies_dep;
DROP TABLE plugin_dependencies;
CREATE TABLE plugin_dependencies (
    plugin_cid TEXT NOT NULL REFERENCES plugin_installed(plugin_cid) ON DELETE CASCADE,
    dependency_id TEXT NOT NULL,                                                         -- manifest id: did:key:<author>#<slug>
    dependency_min_version TEXT NOT NULL,
    PRIMARY KEY (plugin_cid, dependency_id)
);
CREATE INDEX idx_plugin_dependencies_dep ON plugin_dependencies(dependency_id);

-- Graded plugin submissions record the exact manifest that graded them,
-- beside the grader hash they already carry.
ALTER TABLE element_submissions ADD COLUMN plugin_manifest_cid TEXT;
