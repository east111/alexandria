//! Observe the content at the provider boundary, after prompt formatting,
//! cache-prefix splitting, image encoding and previous-step assembly.
use std::collections::BTreeSet;

use alexandria_ai::{ChatRequest, Role};
use alexandria_learning_contracts::model_tasks::{KeyOwner, ModelTask, Tier};
use serde_json::{json, Value};

use crate::ai_access::{may_send, Destination};
use crate::ai_chat::turn::fixtures::{born_years_ago, connection, db};

#[derive(Default)]
pub(crate) struct Fields(BTreeSet<String>);

impl Fields {
    pub(crate) fn json(&mut self, value: &Value) {
        fn visit(fields: &mut BTreeSet<String>, prefix: String, value: &Value) {
            match value {
                Value::Object(map) if !map.is_empty() => {
                    for (key, child) in map {
                        let path = if prefix.is_empty() {
                            key.clone()
                        } else {
                            format!("{prefix}.{key}")
                        };
                        visit(fields, path, child);
                    }
                }
                Value::Array(items) if !items.is_empty() => {
                    for child in items {
                        visit(fields, prefix.clone(), child);
                    }
                }
                _ => {
                    assert!(!prefix.is_empty());
                    fields.insert(prefix);
                }
            }
        }
        visit(&mut self.0, String::new(), value);
    }

    /// For text prompts, assert the entire rendered message. Substitutions
    /// identify the content fields inside the text, including repeated ones.
    pub(crate) fn rendered(&mut self, actual: &str, template: &str, values: &[(&str, &str)]) {
        let mut expected = template.to_owned();
        for &(field, value) in values {
            let slot = format!("{{{field}}}");
            assert!(expected.contains(&slot), "missing slot {slot}");
            expected = expected.replace(&slot, value);
            self.0.insert(field.to_owned());
        }
        assert_eq!(actual, expected);
    }

    pub(crate) fn assert_task(&self, task: ModelTask) {
        assert_eq!(
            self.0,
            task.row().fields.iter().map(|s| s.to_string()).collect(),
            "{task:?}"
        );
    }
}

/// Fixed provider options are separate from the content disclosure. A new
/// serialized request or message field must still fail the fixture.
pub(crate) fn envelope(
    task: ModelTask,
    request: &alexandria_learning_contracts::model_tasks::TaskRequest<ChatRequest>,
    roles: &[Role],
    cache: usize,
    image: bool,
    schema: bool,
) {
    assert_eq!(request.task, task);
    let wire = serde_json::to_value(&request.payload).unwrap();
    let mut expected = json!({"model":request.model, "max_output_tokens":request.max_output_tokens, "messages":[]});
    if cache > 0 {
        expected["cache_prefix"] = json!(cache);
    }
    if schema {
        expected["output_schema"] = json!(request.output_schema.as_ref().unwrap());
    }
    let messages: Vec<_> = roles
        .iter()
        .zip(&request.messages)
        .enumerate()
        .map(|(i, (role, m))| {
            let mut msg = json!({"role":role, "content":m.content});
            if image && i == 1 {
                msg["image_png"] = json!(m.image_png.as_ref().unwrap());
            }
            msg
        })
        .collect();
    assert_eq!(request.messages.len(), roles.len());
    expected["messages"] = json!(messages);
    assert_eq!(wire, expected);
}

#[test]
fn no_row_can_reach_a_hosted_model_from_an_under_13_profile() {
    let db = db();
    connection(&db, "host", "cloud", "https://api.openai.com/v1", None);
    let stored = |id| alexandria_studio::store::connection(&db, id).unwrap().value;
    let hosted = stored("host");
    let local = stored("c1");
    for &task in ModelTask::ALL {
        born_years_ago(&db, 12);
        assert!(
            may_send(&db, task, Destination::Connection(&hosted)).is_err(),
            "{task:?}"
        );
        assert!(
            may_send(&db, task, Destination::DecisionService).is_err(),
            "{task:?}"
        );
        let row = task.row();
        let app_key = matches!(row.key_owner, KeyOwner::Person | KeyOwner::Author);
        let generative = app_key && matches!(row.tier, Tier::Cheap | Tier::Strong);
        assert_eq!(
            may_send(&db, task, Destination::Connection(&local)).is_ok(),
            generative || (app_key && row.tier == Tier::Local),
            "{task:?}"
        );
        born_years_ago(&db, 30);
        assert_eq!(
            may_send(&db, task, Destination::Connection(&hosted)).is_ok(),
            generative,
            "{task:?}"
        );
        assert_eq!(
            may_send(&db, task, Destination::DecisionService).is_ok(),
            app_key && row.tier == Tier::Decision,
            "{task:?}"
        );
    }
}
