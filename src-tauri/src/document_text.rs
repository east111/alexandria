//! Text of an uploaded document, for skill matching.
//!
//! Plain text is checked in-process. On desktop a PDF is parsed in a child
//! process: the app runs its own executable in a hidden extraction mode
//! (dispatched from `main` by [`run_child_if_requested`] before Tauri starts),
//! writes the document to the child's stdin and reads the text from its
//! stdout. The parent keeps the size, time and output limits; a child that
//! crashes, exits with an error or passes the time limit is stopped and gives
//! the ordinary "couldn't read" error, and the app carries on. Mobile parses
//! on a blocking thread in-process.

use std::time::Duration;

const MIB: usize = 1024 * 1024;

/// Largest uploaded document whose text is extracted (20 MiB). The upload
/// screen checks the same limit before it reads the file
/// (`MAX_DOCUMENT_BYTES` in `src/composables/useSkillBootstrap.ts`).
pub(crate) const MAX_DOCUMENT_BYTES: usize = 20 * MIB;

/// How long text extraction may run before the screen falls back to pasted
/// text.
const EXTRACT_TIME_LIMIT: Duration = Duration::from_secs(15);

/// Extracted text is cut to this many bytes (1 MiB), well past any resume.
const MAX_EXTRACTED_TEXT_BYTES: usize = MIB;

/// Why no text came back from an uploaded document. The screen shows one
/// sentence for all of them; the variants keep the logs and tests precise.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub(crate) enum ExtractError {
    #[error("this file is larger than {mib} MiB", mib = MAX_DOCUMENT_BYTES / MIB)]
    TooLarge,
    #[error("reading text from this file took too long")]
    TimedOut,
    #[error("couldn't read text from this file")]
    Unreadable,
}

/// Text of an uploaded document: size check, then UTF-8 text in-process or a
/// PDF parsed under the time and output limits.
pub(crate) async fn extract_document_text(data: Vec<u8>) -> Result<String, ExtractError> {
    if data.len() > MAX_DOCUMENT_BYTES {
        log::debug!(
            "bootstrap: document of {} bytes is over the size limit",
            data.len()
        );
        return Err(ExtractError::TooLarge);
    }
    if !is_pdf(&data) {
        return plain_text(data).map(|text| cut_to_limit(text, MAX_EXTRACTED_TEXT_BYTES));
    }
    pdf_text_within_limits(data).await
}

#[cfg(desktop)]
async fn pdf_text_within_limits(data: Vec<u8>) -> Result<String, ExtractError> {
    child::extract(child::command()?, data, EXTRACT_TIME_LIMIT).await
}

#[cfg(mobile)]
async fn pdf_text_within_limits(data: Vec<u8>) -> Result<String, ExtractError> {
    extract_on_blocking_thread(data, EXTRACT_TIME_LIMIT, pdf_text).await
}

fn is_pdf(data: &[u8]) -> bool {
    data.starts_with(b"%PDF")
}

fn plain_text(data: Vec<u8>) -> Result<String, ExtractError> {
    String::from_utf8(data).map_err(|_| {
        log::debug!("bootstrap: document is neither PDF nor UTF-8 text");
        ExtractError::Unreadable
    })
}

/// Text of a PDF. The parser's error can quote the file, so only the fact is
/// logged.
fn pdf_text(data: &[u8]) -> Result<String, ExtractError> {
    pdf_extract::extract_text_from_mem(data).map_err(|_| {
        log::debug!("bootstrap: PDF text could not be read");
        ExtractError::Unreadable
    })
}

/// `text` cut to at most `limit` bytes, at a character boundary.
fn cut_to_limit(mut text: String, limit: usize) -> String {
    if text.len() > limit {
        log::debug!("bootstrap: extracted text cut to {limit} bytes");
        let mut end = limit;
        while !text.is_char_boundary(end) {
            end -= 1;
        }
        text.truncate(end);
    }
    text
}

/// `extractor` on a blocking thread under `time_limit`, its text cut to the
/// output limit.
#[cfg(any(mobile, test))]
async fn extract_on_blocking_thread<F>(
    data: Vec<u8>,
    time_limit: Duration,
    extractor: F,
) -> Result<String, ExtractError>
where
    F: FnOnce(&[u8]) -> Result<String, ExtractError> + Send + 'static,
{
    let task = tokio::task::spawn_blocking(move || extractor(&data));
    match tokio::time::timeout(time_limit, task).await {
        Err(_) => {
            // A blocking thread cannot be cancelled; its result is dropped.
            log::debug!("bootstrap: text extraction passed the time limit");
            Err(ExtractError::TimedOut)
        }
        Ok(Err(join_error)) => {
            // A parser panic (in unwinding builds) surfaces here as a join error.
            log::debug!(
                "bootstrap: text extraction stopped (panicked: {})",
                join_error.is_panic()
            );
            Err(ExtractError::Unreadable)
        }
        Ok(Ok(result)) => result.map(|text| cut_to_limit(text, MAX_EXTRACTED_TEXT_BYTES)),
    }
}

// ---- Child process (desktop) ---------------------------------------------

/// First argument that starts the executable in extraction mode.
#[cfg(desktop)]
const CHILD_FLAG: &str = "--alexandria-extract-document-text";

/// In extraction mode, read a PDF from stdin, write its text to stdout and
/// exit; otherwise return. `main` calls this before Tauri starts, so the
/// child opens no window, profile or network.
#[cfg(desktop)]
pub fn run_child_if_requested() {
    let mut args = std::env::args_os().skip(1);
    if args.next().as_deref() != Some(std::ffi::OsStr::new(CHILD_FLAG)) || args.next().is_some() {
        return;
    }
    let code = child_main(std::io::stdin().lock(), std::io::stdout().lock());
    std::process::exit(code);
}

/// The child's work: the document from `input`, its text (cut to the output
/// limit) to `output`. Exit code 0 on success, 1 when the text could not be
/// read or written, 2 for a document over the size limit.
#[cfg(any(desktop, test))]
fn child_main(input: impl std::io::Read, mut output: impl std::io::Write) -> i32 {
    use std::io::Read;
    let mut data = Vec::new();
    if input
        .take(MAX_DOCUMENT_BYTES as u64 + 1)
        .read_to_end(&mut data)
        .is_err()
    {
        return 1;
    }
    if data.len() > MAX_DOCUMENT_BYTES {
        return 2;
    }
    let Ok(text) = pdf_text(&data) else {
        return 1;
    };
    let text = cut_to_limit(text, MAX_EXTRACTED_TEXT_BYTES);
    match output
        .write_all(text.as_bytes())
        .and_then(|()| output.flush())
    {
        Ok(()) => 0,
        Err(_) => 1,
    }
}

#[cfg(desktop)]
mod child {
    use super::{cut_to_limit, ExtractError, CHILD_FLAG, MAX_EXTRACTED_TEXT_BYTES};
    use std::process::Stdio;
    use std::time::Duration;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::process::Command;

    /// The app's own executable in extraction mode.
    pub(super) fn command() -> Result<Command, ExtractError> {
        let exe = std::env::current_exe().map_err(|error| {
            log::warn!("bootstrap: cannot locate the app executable: {error}");
            ExtractError::Unreadable
        })?;
        let mut command = Command::new(exe);
        command.arg(CHILD_FLAG);
        #[cfg(windows)]
        {
            // No console window for the child of a console-subsystem build.
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
        Ok(command)
    }

    enum Finished {
        Exited(Vec<u8>, std::process::ExitStatus),
        OverLimit(Vec<u8>),
    }

    /// Run `command` with `data` on stdin and its stdout as the text, under
    /// `time_limit` and the output limit. The child is killed on timeout and
    /// when it writes past the output limit (the text is then cut there).
    pub(super) async fn extract(
        mut command: Command,
        data: Vec<u8>,
        time_limit: Duration,
    ) -> Result<String, ExtractError> {
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        let mut child = command.spawn().map_err(|error| {
            log::warn!("bootstrap: text extraction could not start: {error}");
            ExtractError::Unreadable
        })?;
        let (Some(mut stdin), Some(stdout)) = (child.stdin.take(), child.stdout.take()) else {
            return Err(ExtractError::Unreadable);
        };
        // A child that exits without reading closes the pipe; the write then
        // fails and the exit status decides the outcome.
        tokio::spawn(async move {
            let _ = stdin.write_all(&data).await;
        });

        let limit = MAX_EXTRACTED_TEXT_BYTES;
        let run = async {
            let mut text = Vec::new();
            stdout
                .take(limit as u64 + 1)
                .read_to_end(&mut text)
                .await
                .ok()?;
            if text.len() > limit {
                return Some(Finished::OverLimit(text));
            }
            let status = child.wait().await.ok()?;
            Some(Finished::Exited(text, status))
        };
        let finished = tokio::time::timeout(time_limit, run).await;
        match finished {
            Err(_) => {
                log::debug!("bootstrap: text extraction passed the time limit");
                stop(&mut child).await;
                Err(ExtractError::TimedOut)
            }
            Ok(None) => {
                stop(&mut child).await;
                Err(ExtractError::Unreadable)
            }
            Ok(Some(Finished::OverLimit(mut text))) => {
                log::debug!("bootstrap: extracted text cut to {limit} bytes");
                stop(&mut child).await;
                text.truncate(limit);
                utf8_cut(text).map(|text| cut_to_limit(text, limit))
            }
            Ok(Some(Finished::Exited(text, status))) => {
                if !status.success() {
                    log::debug!("bootstrap: text extraction stopped ({status})");
                    return Err(ExtractError::Unreadable);
                }
                utf8_cut(text)
            }
        }
    }

    async fn stop(child: &mut tokio::process::Child) {
        let _ = child.start_kill();
        let _ = child.wait().await;
    }

    /// `bytes` as text, dropping a character the cut left incomplete at the
    /// end. Invalid UTF-8 elsewhere is unreadable.
    fn utf8_cut(bytes: Vec<u8>) -> Result<String, ExtractError> {
        match String::from_utf8(bytes) {
            Ok(text) => Ok(text),
            Err(error) if error.utf8_error().error_len().is_none() => {
                let valid = error.utf8_error().valid_up_to();
                let mut bytes = error.into_bytes();
                bytes.truncate(valid);
                String::from_utf8(bytes).map_err(|_| ExtractError::Unreadable)
            }
            Err(_) => Err(ExtractError::Unreadable),
        }
    }

    #[cfg(all(test, unix))]
    mod tests {
        use super::*;
        use std::time::Instant;

        fn sh(script: &str) -> Command {
            let mut command = Command::new("sh");
            command.arg("-c").arg(script);
            command
        }

        const LIMIT: Duration = Duration::from_secs(10);

        #[tokio::test]
        async fn returns_the_text_the_child_writes() {
            let text = extract(
                sh("cat >/dev/null; printf 'Rust and Postgres'"),
                b"%PDF-1.4".to_vec(),
                LIMIT,
            )
            .await;
            assert_eq!(text.as_deref(), Ok("Rust and Postgres"));
        }

        #[tokio::test]
        async fn hands_the_document_to_the_child() {
            let text = extract(sh("cat"), b"%PDF-1.4 body".to_vec(), LIMIT).await;
            assert_eq!(text.as_deref(), Ok("%PDF-1.4 body"));
        }

        #[tokio::test]
        async fn a_crashing_child_is_unreadable() {
            let result = extract(
                sh("cat >/dev/null; printf partial; kill -ABRT $$"),
                b"%PDF".to_vec(),
                LIMIT,
            )
            .await;
            assert_eq!(result, Err(ExtractError::Unreadable));
        }

        #[tokio::test]
        async fn a_child_that_exits_with_an_error_is_unreadable() {
            // Exits without reading stdin, so the parent's write also fails.
            let result = extract(sh("exit 1"), vec![b'%'; 1024 * 1024], LIMIT).await;
            assert_eq!(result, Err(ExtractError::Unreadable));
        }

        #[tokio::test]
        async fn a_child_past_the_time_limit_is_killed() {
            let started = Instant::now();
            let result = extract(
                sh("exec sleep 30"),
                b"%PDF".to_vec(),
                Duration::from_millis(200),
            )
            .await;
            assert_eq!(result, Err(ExtractError::TimedOut));
            assert!(started.elapsed() < Duration::from_secs(5));
        }

        #[tokio::test]
        async fn output_past_the_limit_is_cut_and_the_child_stopped() {
            // `yes` never ends and never reads stdin.
            let started = Instant::now();
            let text = extract(sh("exec yes"), b"%PDF".to_vec(), LIMIT)
                .await
                .unwrap();
            assert_eq!(text.len(), MAX_EXTRACTED_TEXT_BYTES);
            assert!(text.starts_with("y\ny\n"));
            assert!(started.elapsed() < Duration::from_secs(5));
        }

        #[tokio::test]
        async fn output_cut_inside_a_character_drops_that_character() {
            // 'é' is two bytes; an odd number of leading bytes puts the cut
            // inside one.
            let script = "cat >/dev/null; printf a; while :; do printf 'éééééééé'; done";
            let text = extract(sh(script), b"%PDF".to_vec(), LIMIT).await.unwrap();
            assert_eq!(text.len(), MAX_EXTRACTED_TEXT_BYTES - 1);
            assert!(text[1..].chars().all(|c| c == 'é'));
        }

        #[tokio::test]
        async fn output_that_is_not_text_is_unreadable() {
            let result = extract(
                sh("cat >/dev/null; printf '\\377\\376abc'"),
                b"%PDF".to_vec(),
                LIMIT,
            )
            .await;
            assert_eq!(result, Err(ExtractError::Unreadable));
        }

        #[tokio::test]
        async fn a_missing_executable_is_unreadable() {
            let result = extract(
                Command::new("/nonexistent/alexandria-extractor"),
                b"%PDF".to_vec(),
                LIMIT,
            )
            .await;
            assert_eq!(result, Err(ExtractError::Unreadable));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A minimal one-page PDF whose page shows `text` in Helvetica.
    fn pdf_with_text(text: &str) -> Vec<u8> {
        let content = format!("BT /F1 18 Tf 72 712 Td ({text}) Tj ET");
        let objects = [
            "<< /Type /Catalog /Pages 2 0 R >>".to_string(),
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>".to_string(),
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] \
             /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>"
                .to_string(),
            format!(
                "<< /Length {} >>\nstream\n{content}\nendstream",
                content.len()
            ),
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_string(),
        ];
        let mut out = b"%PDF-1.4\n".to_vec();
        let mut offsets = Vec::new();
        for (i, body) in objects.iter().enumerate() {
            offsets.push(out.len());
            out.extend_from_slice(format!("{} 0 obj\n{body}\nendobj\n", i + 1).as_bytes());
        }
        let xref = out.len();
        out.extend_from_slice(format!("xref\n0 {}\n", objects.len() + 1).as_bytes());
        out.extend_from_slice(b"0000000000 65535 f \n");
        for offset in offsets {
            out.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
        }
        out.extend_from_slice(
            format!(
                "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
                objects.len() + 1
            )
            .as_bytes(),
        );
        out
    }

    #[test]
    fn the_child_writes_the_text_of_a_pdf() {
        let mut out = Vec::new();
        assert_eq!(
            child_main(&pdf_with_text("Rust and Postgres")[..], &mut out),
            0
        );
        let text = String::from_utf8(out).unwrap();
        assert!(text.contains("Rust and Postgres"), "got {text:?}");
    }

    #[test]
    fn the_child_fails_on_a_truncated_pdf() {
        let pdf = pdf_with_text("Rust and Postgres");
        let mut out = Vec::new();
        assert_eq!(child_main(&pdf[..pdf.len() / 2], &mut out), 1);
        assert!(out.is_empty());
    }

    #[test]
    fn the_child_refuses_a_document_over_the_size_limit() {
        let mut data = pdf_with_text("Rust");
        data.resize(MAX_DOCUMENT_BYTES + 1, b' ');
        assert_eq!(child_main(&data[..], std::io::sink()), 2);
    }

    #[test]
    fn a_truncated_pdf_is_unreadable() {
        let pdf = pdf_with_text("Rust and Postgres");
        assert_eq!(
            pdf_text(&pdf[..pdf.len() / 2]),
            Err(ExtractError::Unreadable)
        );
    }

    #[test]
    fn the_size_error_names_the_limit() {
        assert_eq!(
            ExtractError::TooLarge.to_string(),
            "this file is larger than 20 MiB"
        );
    }

    #[tokio::test]
    async fn refuses_a_document_over_the_size_limit() {
        let mut data = pdf_with_text("Rust");
        data.resize(MAX_DOCUMENT_BYTES + 1, b' ');
        assert_eq!(
            extract_document_text(data).await,
            Err(ExtractError::TooLarge)
        );
    }

    #[tokio::test]
    async fn reads_a_document_at_the_size_limit() {
        let mut data = b"SQL".to_vec();
        data.resize(MAX_DOCUMENT_BYTES, b' ');
        let text = extract_document_text(data).await.unwrap();
        assert!(text.starts_with("SQL"));
        assert_eq!(text.len(), MAX_EXTRACTED_TEXT_BYTES);
    }

    #[tokio::test]
    async fn passes_plain_text_through() {
        let text = extract_document_text("Wrote SQL — daily".as_bytes().to_vec())
            .await
            .unwrap();
        assert_eq!(text, "Wrote SQL — daily");
    }

    #[tokio::test]
    async fn refuses_bytes_that_are_neither_pdf_nor_text() {
        let png = vec![
            0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0xff, 0x00, 0xfe,
        ];
        assert_eq!(
            extract_document_text(png).await,
            Err(ExtractError::Unreadable)
        );
    }

    #[tokio::test]
    async fn gives_up_on_an_extractor_that_runs_past_the_time_limit() {
        let (release, wait) = std::sync::mpsc::channel::<()>();
        let result =
            extract_on_blocking_thread(b"text".to_vec(), Duration::from_millis(50), move |_| {
                let _ = wait.recv();
                Ok("late".into())
            })
            .await;
        assert_eq!(result, Err(ExtractError::TimedOut));
        drop(release);
    }

    #[tokio::test]
    async fn a_panicking_extractor_returns_an_error() {
        let result = extract_on_blocking_thread(b"text".to_vec(), Duration::from_secs(5), |_| {
            panic!("parser bug")
        })
        .await;
        assert_eq!(result, Err(ExtractError::Unreadable));
    }

    #[tokio::test]
    async fn cuts_extracted_text_at_the_output_limit() {
        // Three-byte characters, so the cut lands inside one.
        let long = "€".repeat(MAX_EXTRACTED_TEXT_BYTES / 3 + 10);
        let text =
            extract_on_blocking_thread(b"x".to_vec(), Duration::from_secs(5), move |_| Ok(long))
                .await
                .unwrap();
        assert!(text.len() <= MAX_EXTRACTED_TEXT_BYTES);
        assert!(text.len() > MAX_EXTRACTED_TEXT_BYTES - 3);
        assert!(text.chars().all(|c| c == '€'));
    }
}
