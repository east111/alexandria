//! Which listed model to suggest for everyday tutoring and chat.
//!
//! A connection lists the models its provider offers. When that list holds a
//! small model, setup suggests it: everyday tutoring and chat do not need the
//! strongest model, and a small one answers faster and costs less. Every
//! rule about what counts as small lives in this module, over model ids
//! alone, so it reads the same list whichever adapter produced it. The
//! suggestion is only ever offered; nothing here changes a saved choice.

use serde::Serialize;

/// A connection's listed models and the one setup suggests, if any.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ModelChoices {
    pub models: Vec<String>,
    pub suggested: Option<String>,
}

impl ModelChoices {
    pub fn from_listing(mut models: Vec<String>) -> Self {
        // A provider can list the Jev classifier beside its text models.
        models.retain(|id| {
            let name = id.rsplit('/').next().unwrap_or(id);
            let family = name.split(['-', ':']).next().unwrap_or(name);
            !family.eq_ignore_ascii_case("jev")
        });
        let suggested = suggested_model(&models);
        Self { models, suggested }
    }
}

/// Small model families, best suggestion first. Each is matched as whole
/// words of the id, so `gemini` is not `mini`.
const SMALL_FAMILIES: &[&[&str]] = &[
    &["haiku"],
    &["flash", "lite"],
    &["luna"],
    &["mini"],
    &["nano"],
    &["flash"],
    &["small"],
    &["lite"],
];

/// Words that mark a listed id as something other than a general chat
/// model (audio, embeddings, search, coding agents, image tools) or as a
/// preview that may disappear.
const NOT_FOR_CHAT: &[&str] = &[
    "audio",
    "banana",
    "bge",
    "coder",
    "codex",
    "dall",
    "embed",
    "embedding",
    "embeddings",
    "exp",
    "guard",
    "image",
    "live",
    "moderation",
    "ocr",
    "preview",
    "realtime",
    "rerank",
    "reranker",
    "research",
    "search",
    "transcribe",
    "tts",
    "whisper",
];

/// A model the person runs counts as small at this many billion parameters
/// or fewer (`llama3.2:3b`, `gemma-4-e4b`).
const SMALL_PARAMETERS_BILLIONS: u32 = 8;

/// The small model to suggest from a listing, or `None` when it has none.
///
/// Candidates are ranked by family (see [`SMALL_FAMILIES`]; a small size
/// tag ranks last), then undated aliases before dated snapshots, then the
/// higher version.
pub fn suggested_model(ids: &[String]) -> Option<String> {
    ids.iter()
        .filter_map(|id| rank(id).map(|rank| (rank, id)))
        .min_by(|(a, _), (b, _)| a.cmp(b))
        .map(|(_, id)| id.clone())
}

/// Lower sorts first: family, dated, then version descending.
type Rank = (usize, bool, std::cmp::Reverse<Vec<u32>>);

fn rank(id: &str) -> Option<Rank> {
    let lower = id.rsplit('/').next()?.to_ascii_lowercase();
    let segments = lower
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '.')
        .filter(|w| !w.is_empty());
    let mut words: Vec<&str> = Vec::new();
    let mut has_small_size = false;
    for seg in segments {
        if let Some(size) = parameters(seg) {
            has_small_size |= size > 0.0 && size <= f64::from(SMALL_PARAMETERS_BILLIONS);
            continue;
        }
        words.extend(seg.split('.').filter(|w| !w.is_empty()));
    }
    if words.iter().any(|w| NOT_FOR_CHAT.contains(w)) {
        return None;
    }
    let family = SMALL_FAMILIES
        .iter()
        .position(|family| words.windows(family.len()).any(|w| w == *family))
        .or_else(|| has_small_size.then_some(SMALL_FAMILIES.len()))?;
    let mut dated = false;
    let mut version = Vec::new();
    for word in &words {
        if is_date_part(word) {
            dated = true;
            break;
        }
        let digits: String = word
            .chars()
            .skip_while(|c| !c.is_ascii_digit())
            .take_while(char::is_ascii_digit)
            .collect();
        if let Ok(n) = digits.parse() {
            version.push(n);
        }
    }
    Some((family, dated, std::cmp::Reverse(version)))
}

/// A parameter-count tag in billions: `3b`, `8b`, `1.5b`, `e4b`.
fn parameters(segment: &str) -> Option<f64> {
    let number = segment.strip_suffix('b')?;
    let number = number.strip_prefix('e').unwrap_or(number);
    number.parse().ok()
}

/// A snapshot marker: a year (`2025`), a packed date (`20241022`) or a
/// numbered release (`001`).
fn is_date_part(word: &str) -> bool {
    word.bytes().all(|b| b.is_ascii_digit())
        && (word.len() >= 4 || (word.len() == 3 && word.starts_with('0')))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pick(ids: &[&str]) -> Option<String> {
        let ids: Vec<String> = ids.iter().map(|s| s.to_string()).collect();
        suggested_model(&ids)
    }

    /// The Messages API listing: ids, newest generation first.
    #[test]
    fn a_messages_api_listing_suggests_its_newest_small_model() {
        let listing = [
            "claude-3-5-haiku-20241022",
            "claude-haiku-4-5",
            "claude-haiku-4-5-20251001",
            "claude-haiku-5-5",
            "claude-opus-4-5",
            "claude-sonnet-4-5",
        ];
        assert_eq!(pick(&listing).as_deref(), Some("claude-haiku-5-5"));
        assert_eq!(pick(&["claude-opus-4-5", "claude-sonnet-4-5"]), None);
    }

    /// An OpenAI-compatible listing mixes chat models with audio, embedding,
    /// search and coding models that share the small families' names.
    #[test]
    fn a_compatible_listing_suggests_a_small_chat_model_and_skips_specialised_ones() {
        let listing = [
            "chatgpt-4o-latest",
            "codex-mini-latest",
            "gpt-4o-mini",
            "gpt-4o-mini-transcribe",
            "gpt-4o-mini-tts",
            "gpt-5-mini",
            "gpt-5.4",
            "gpt-5.4-mini",
            "gpt-5.4-mini-2026-03-17",
            "gpt-5.4-nano",
            "gpt-realtime-mini",
            "o4-mini",
            "o4-mini-deep-research",
            "text-embedding-3-small",
        ];
        assert_eq!(pick(&listing).as_deref(), Some("gpt-5.4-mini"));
        let only_specialised = [
            "gpt-5.4",
            "gpt-4o-mini-transcribe",
            "gpt-4o-mini-search-preview",
            "text-embedding-3-small",
            "codex-mini-latest",
        ];
        assert_eq!(pick(&only_specialised), None);
    }

    #[test]
    fn a_compatible_listing_from_other_hosts_finds_their_small_models() {
        let gemini = [
            "models/gemini-2.5-flash-preview-tts",
            "models/gemini-3.5-flash-lite",
            "models/gemini-3.5-pro",
            "models/gemini-3.8-flash",
            "models/gemini-embedding-001",
            "models/gemma-4-e4b-it",
        ];
        assert_eq!(
            pick(&gemini).as_deref(),
            Some("models/gemini-3.5-flash-lite")
        );
        let mistral = ["mistral-large-latest", "mistral-small-latest"];
        assert_eq!(pick(&mistral).as_deref(), Some("mistral-small-latest"));
        let groq = ["llama-3.1-8b-instant", "llama-3.3-70b-versatile"];
        assert_eq!(pick(&groq).as_deref(), Some("llama-3.1-8b-instant"));
        // An aggregator lists every vendor behind a prefix.
        let aggregator = [
            "anthropic/claude-opus-4.5",
            "anthropic/claude-haiku-4.5",
            "openai/gpt-5.4",
            "openrouter/auto",
        ];
        assert_eq!(
            pick(&aggregator).as_deref(),
            Some("anthropic/claude-haiku-4.5")
        );
    }

    /// A model the person runs is small by its parameter count.
    #[test]
    fn a_local_listing_suggests_a_small_model_by_size() {
        let ollama = [
            "llama3.1:70b",
            "llama3.2:3b",
            "nomic-embed-text:latest",
            "qwen2.5:14b",
        ];
        assert_eq!(pick(&ollama).as_deref(), Some("llama3.2:3b"));
        assert_eq!(
            pick(&[
                "llama3.1:70b",
                "qwen2.5:14b",
                "qwen2.5:14.5b",
                "mixtral:8x7b"
            ]),
            None
        );
        assert_eq!(
            pick(&["qwen2.5:14.5b", "qwen2.5:1.5b"]).as_deref(),
            Some("qwen2.5:1.5b")
        );
        // "gemini" holds "mini" but is not the mini family.
        assert_eq!(pick(&["gemini-3.5-pro", "ministral-large"]), None);
    }

    #[test]
    fn fast_large_models_and_small_embedding_models_are_not_chat_suggestions() {
        assert_eq!(pick(&["llama-3-70b-instant", "small/llama3.1:70b"]), None);
        assert_eq!(
            pick(&["BAAI/bge-small-en-v1.5", "deepseek-coder:6.7b"]),
            None
        );
    }

    /// The plan route lists slugs.
    #[test]
    fn a_plan_listing_suggests_its_small_model() {
        let slugs = ["gpt-5.3-codex", "gpt-5.4", "gpt-5.4-mini"];
        assert_eq!(pick(&slugs).as_deref(), Some("gpt-5.4-mini"));
        assert_eq!(pick(&["gpt-5.3-codex", "gpt-5.4"]), None);
        assert_eq!(
            pick(&["gpt-6-astra", "gpt-6-luna"]).as_deref(),
            Some("gpt-6-luna")
        );
    }

    #[test]
    fn chat_choices_omit_the_decision_classifier_from_provider_listings() {
        let choices = ModelChoices::from_listing(vec![
            "jev-1.13.0".into(),
            "provider/jev-1.14.0".into(),
            "gpt-5.4-mini".into(),
        ]);
        assert_eq!(choices.models, ["gpt-5.4-mini"]);
        assert_eq!(choices.suggested.as_deref(), Some("gpt-5.4-mini"));
    }

    #[test]
    fn an_empty_listing_suggests_nothing() {
        assert_eq!(pick(&[]), None);
        assert_eq!(
            ModelChoices::from_listing(vec!["gpt-5.4".into()]),
            ModelChoices {
                models: vec!["gpt-5.4".into()],
                suggested: None
            }
        );
    }
}
