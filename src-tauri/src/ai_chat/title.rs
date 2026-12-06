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

use std::time::Duration;

use alexandria_ai::{ChatRequest, Message};
use alexandria_studio::model::StudioConnection;
use alexandria_studio::store as studio_store;
use rusqlite::Connection;

use super::run::{RunStore, TitleSource};
use super::{now, store};
use crate::ai_access::{self, Surface};
use crate::settings::registry::keys::CHAT_AUTO_TITLES;
use crate::settings::store::SettingsStore;

/// How long a title may take before it is given up.
const TITLE_TIMEOUT: Duration = Duration::from_secs(30);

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
pub fn request(model: &str, question: &str, answer: &str) -> ChatRequest {
    ChatRequest {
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
    }
}

/// Everything a title request needs, read in one database hop.
pub struct TitleCall {
    /// The connection the first answer came from, as it is now.
    pub connection: StudioConnection,
    /// The provider secret. Read once, by whoever sends the request.
    pub key: Option<String>,
    pub request: ChatRequest,
}

impl std::fmt::Debug for TitleCall {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("TitleCall")
            .field("connection", &self.connection.id)
            .field("has_key", &self.key.is_some())
            .finish()
    }
}

/// The title request for `thread_id` if it should be asked now, or `None`
/// when any rule says no: the setting is off, the title is not the
/// placeholder, the thread does not have exactly one completed answer, an
/// attempt is in progress, or the connection may not be used.
pub fn gather(conn: &Connection, thread_id: &str) -> Option<TitleCall> {
    if !SettingsStore::get(conn, CHAT_AUTO_TITLES) {
        return None;
    }
    let thread = store::thread(conn, thread_id).ok()?;
    if thread.title_origin != "placeholder" {
        return None;
    }
    let messages = store::messages(conn, thread_id).ok()?;
    let mut answers = messages
        .iter()
        .filter(|m| m.role == "assistant" && m.status == "complete");
    let answer = answers.next()?;
    if answers.next().is_some() {
        return None;
    }
    let question = messages
        .iter()
        .find(|m| Some(&m.id) == answer.reply_to.as_ref())?;
    ai_access::no_attempt_in_progress(conn, Surface::ChatTitle).ok()?;
    let doc = studio_store::connection(conn, answer.connection_id.as_deref()?).ok()?;
    ai_access::may_use(conn, &doc.value).ok()?;
    let key = studio_store::secret(conn, &doc.id).ok()?;
    let model = answer.model_id.as_deref().unwrap_or(&doc.value.model);
    Some(TitleCall {
        request: request(model, &question.content, &answer.content),
        key,
        connection: doc.value,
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

/// Saves `title` as the thread's automatic title, unless the person typed
/// one meanwhile or an attempt started. The written title, or `None`.
pub fn save(conn: &Connection, thread_id: &str, title: &str) -> Option<String> {
    ai_access::no_attempt_in_progress(conn, Surface::ChatTitle).ok()?;
    store::set_automatic_title(conn, thread_id, title, &now())
        .ok()
        .flatten()
        .map(|thread| thread.title)
}

/// Asks for and saves a thread's automatic title if the rules allow it now.
/// Returns the title written; every refusal and failure is `None`, with no
/// message to the learner.
pub async fn name(
    db: &impl RunStore,
    thread_id: &str,
    source: Box<dyn TitleSource>,
) -> Option<String> {
    let id = thread_id.to_string();
    let call = db
        .execute("chat.title.gather", move |conn| Ok(gather(conn, &id)))
        .await
        .ok()??;
    let reply = match tokio::time::timeout(TITLE_TIMEOUT, source.ask(call)).await {
        Ok(Ok(reply)) => reply,
        Ok(Err(_)) | Err(_) => {
            log::info!("chat: no automatic title; the placeholder stays");
            return None;
        }
    };
    let title = clean(&reply)?;
    let id = thread_id.to_string();
    db.execute("chat.title.save", move |conn| Ok(save(conn, &id, &title)))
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
        );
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
