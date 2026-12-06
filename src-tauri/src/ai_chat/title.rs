//! Automatic thread titles.
//!
//! After a chat's first completed exchange, the run asks the same
//! connection for a short title, built from that exchange only (see
//! [`request`]). The request is made only when every rule a chat turn
//! follows still allows it: the `chat.auto_titles` setting is on, the title
//! is still the placeholder (a typed title is never replaced), no assessment
//! attempt or interview check is in progress, and the age and guardian rules
//! allow the connection ([`ai_access::may_use`]). Any refusal or failure
//! skips the title with no message; the placeholder stays.

use alexandria_ai::{ChatRequest, Message};
use alexandria_learning_contracts::model_tasks::{ModelTask, TaskRequest};
use alexandria_studio::model::StudioConnection;
use alexandria_studio::store as studio_store;
use rusqlite::Connection;

use super::run::{RunStore, TitleSource};
use super::turn::Begun;
use super::{now, store};
use crate::ai_access::{self, Destination, Surface};
use crate::settings::registry::keys::CHAT_AUTO_TITLES;
use crate::settings::store::SettingsStore;

/// The longest title kept; a longer reply is cut.
const MAX_TITLE_CHARS: usize = 60;

/// What the model is asked to do with the first exchange.
const INSTRUCTION: &str = "Name this conversation in at most six words, in the language it is \
                           written in. Reply with the name only: no quotes, no full stop.";

/// A title needs a few words back, never a long answer.
const MAX_OUTPUT_TOKENS: u32 = 24;

/// Each side of the exchange is cut to its opening: a title needs the gist.
const MAX_SIDE_CHARS: usize = 1_000;

fn opening(text: &str) -> &str {
    match text.char_indices().nth(MAX_SIDE_CHARS) {
        Some((end, _)) => &text[..end],
        None => text,
    }
}

/// The one title request: the first question and its answer as stored, and
/// nothing else. No lesson text, memory, attachments or later messages.
pub fn request(model: &str, question: &str, answer: &str) -> TaskRequest<ChatRequest> {
    ModelTask::ThreadTitle.request(ChatRequest {
        model: model.to_string(),
        messages: vec![
            Message::system(INSTRUCTION),
            Message::user(format!(
                "Question:\n{}\n\nAnswer:\n{}",
                opening(question),
                opening(answer)
            )),
        ],
        max_output_tokens: MAX_OUTPUT_TOKENS,
        temperature: None,
        output_schema: None,
        cache_prefix: 0,
    })
}

/// The destination reviewed for this exchange and the thread it may name.
#[derive(Clone)]
pub struct TitleScope {
    pub thread_id: String,
    pub connection: StudioConnection,
}

impl TitleScope {
    /// Recheck after connection setup and before saving a late reply.
    pub fn allowed(&self, conn: &Connection) -> Option<()> {
        if !SettingsStore::try_get(conn, &CHAT_AUTO_TITLES).ok()?
            || store::thread(conn, &self.thread_id).ok()?.title_origin != "placeholder"
        {
            return None;
        }
        ai_access::no_attempt_in_progress(conn, Surface::ChatTitle).ok()?;
        let current = studio_store::connection(conn, &self.connection.id).ok()?;
        if current.value != self.connection {
            return None;
        }
        ai_access::may_send(
            conn,
            ModelTask::ThreadTitle,
            Destination::Connection(&current.value),
        )
        .ok()
    }
}

pub struct TitleCall {
    pub scope: TitleScope,
    pub key: Option<String>,
    pub request: TaskRequest<ChatRequest>,
}

/// Called in the database operation that saved this answer. Count earlier
/// completions across the whole thread, including older answer versions.
pub fn gather(conn: &Connection, begun: &Begun, answer: &str) -> Option<TitleCall> {
    let run = &begun.run;
    let first: bool = conn
        .query_row(
            "SELECT NOT EXISTS (SELECT 1 FROM chat_messages
          WHERE thread_id = ?1 AND role = 'assistant' AND status = 'complete' AND id <> ?2)",
            [&run.thread_id, &run.assistant_message.id],
            |row| row.get(0),
        )
        .ok()?;
    if !first {
        return None;
    }
    let scope = TitleScope {
        thread_id: run.thread_id.clone(),
        connection: begun.connection.clone(),
    };
    scope.allowed(conn)?;
    let model = run.assistant_message.model_id.as_deref()?;
    let key = studio_store::secret(conn, &scope.connection.id).ok()?;
    Some(TitleCall {
        scope,
        key,
        request: request(model, &run.user_message.content, answer),
    })
}

/// The model's reply as a title: its first line, without surrounding quotes
/// or a full stop, cut to [`MAX_TITLE_CHARS`]. `None` when nothing is left.
pub fn clean(reply: &str) -> Option<String> {
    let line = reply.lines().map(str::trim).find(|l| !l.is_empty())?;
    let quotes: &[char] = &['"', '\'', '“', '”', '‘', '’', '«', '»', '`', '*'];
    let line = line
        .trim_matches(quotes)
        .trim_end_matches(['.', '。', '।', '۔']);
    let line = line.trim_matches(quotes).trim();
    let title: String = line.chars().take(MAX_TITLE_CHARS).collect();
    let title = title.trim().to_string();
    (!title.is_empty()).then_some(title)
}

/// Ask once, saving only while this thread and connection still allow it.
pub async fn name(
    db: &impl RunStore,
    call: TitleCall,
    source: Box<dyn TitleSource>,
) -> Option<String> {
    let scope = call.scope.clone();
    let reply = source.ask(call).await.ok()?;
    let title = clean(&reply)?;
    db.execute("chat.title.save", move |conn| {
        if scope.allowed(conn).is_none() {
            return Ok(None);
        }
        Ok(
            store::set_automatic_title(conn, &scope.thread_id, &title, &now())
                .map_err(|err| err.to_string())?
                .map(|thread| thread.title),
        )
    })
    .await
    .ok()?
}

#[cfg(test)]
mod tests {
    use super::*;
    use alexandria_ai::{Message, Role};

    #[test]
    fn the_title_request_carries_the_first_exchange_only() {
        let ChatRequest {
            model,
            messages,
            max_output_tokens,
            temperature,
            output_schema,
            cache_prefix,
        } = request(
            "small-model",
            "What is Bayes' rule?",
            "It relates P(A|B) to P(B|A).",
        )
        .payload;
        assert_eq!(model, "small-model");
        assert_eq!(max_output_tokens, 24);
        assert_eq!(temperature, None);
        assert_eq!(output_schema, None);
        assert_eq!(cache_prefix, 0);
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[0].role, Role::System);
        assert_eq!(
            messages[0].content,
            "Name this conversation in at most six words, in the language it is written in. \
             Reply with the name only: no quotes, no full stop."
        );
        assert_eq!(
            messages[1],
            Message::user(
                "Question:\nWhat is Bayes' rule?\n\nAnswer:\nIt relates P(A|B) to P(B|A)."
            )
        );
    }

    #[test]
    fn a_long_exchange_is_cut_to_its_opening() {
        let question = "q".repeat(1_500);
        let answer = "é".repeat(4_000);
        let request = request("m", &question, &answer);
        let expected = format!(
            "Question:\n{}\n\nAnswer:\n{}",
            "q".repeat(1_000),
            "é".repeat(1_000)
        );
        assert_eq!(request.messages[1].content, expected);
    }
}
