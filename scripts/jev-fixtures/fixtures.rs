// This example runs only in the temporary pinned crate assembled by run.sh.
use std::collections::BTreeMap;
use std::error::Error;
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::time::{Duration, Instant};

use alexandria_decisions::evaluation::{evaluate, Example, Manifest};
use alexandria_decisions::{learning, Config, Question, Request, Response, MODEL};
use alexandria_learning_contracts::{hash, Task, TaxonomySnapshot};
use serde::{Deserialize, Serialize};
use serde_json::json;

type Result<T> = std::result::Result<T, Box<dyn Error>>;

fn contracts(job_description: &str) -> Vec<Request> {
    // Match the Choice and Score requests in the crate tests, and cover Noul.
    vec![
        Request::new(
            json!(job_description),
            BTreeMap::from([("q".into(), Question::choice("Supported?", &["yes", "no"]))]),
        ),
        Request::new(
            json!(job_description),
            BTreeMap::from([(
                "score".into(),
                Question::Score {
                    instructions: json!("quality"),
                    criteria: vec![json!("low"), json!("high")],
                },
            )]),
        ),
        Request::new(
            json!(job_description),
            BTreeMap::from([(
                "n".into(),
                Question::Noul {
                    instructions: json!("Does the job description require SQL?"),
                },
            )]),
        ),
    ]
}

#[derive(Serialize, Deserialize)]
struct Attempt {
    request_digest: String,
    latency_ms: u64,
    result: std::result::Result<String, String>,
}

impl Attempt {
    fn check_request(&self, request: &Request) -> Result<()> {
        if self.request_digest != hash(&request.encode()?) {
            return Err("fixture does not match the encoded request".into());
        }
        Ok(())
    }
}

// Round 64k up to 65,536 input tokens and reserve a full context per question,
// even for shared state. Both pins cost USD 0.042/M input tokens; output is free.
fn paired_budget(questions_per_pin: usize) -> Result<(u64, u64)> {
    let tokens = u64::try_from(questions_per_pin)?
        .checked_mul(2 * 65_536)
        .ok_or("token limit exceeded")?;
    let nanodollars = tokens
        .checked_mul(42)
        .filter(|n| *n <= 1_000_000_000)
        .ok_or("two-model run exceeds the authorized USD 1 total")?;
    Ok((tokens, nanodollars))
}

// Preserve the successful wire body even when a new provider version violates
// the application contract. The production client discards those bodies.
async fn capture(
    http: &reqwest::Client,
    endpoint: &str,
    key: &str,
    bytes: Vec<u8>,
) -> Result<String> {
    let mut reply = http
        .post(endpoint)
        .bearer_auth(key)
        .header("Content-Type", "application/json")
        .body(bytes)
        .send()
        .await?;
    if !reply.status().is_success() {
        return Err(format!("HTTP {}", reply.status().as_u16()).into());
    }
    let mut body = Vec::new();
    while let Some(chunk) = reply.chunk().await? {
        if body.len() + chunk.len() > 1_000_000 {
            return Err("provider body exceeds limit".into());
        }
        body.extend_from_slice(&chunk);
    }
    let raw = String::from_utf8(body).map_err(|_| "provider body is not UTF-8")?;
    if raw.contains(key) {
        return Err("provider body contains a credential".into());
    }
    Ok(raw)
}

#[tokio::main]
async fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [stage, action, corpus, rest @ ..] = args.as_slice() else {
        return Err("expected an action and corpus directory".into());
    };
    let corpus = Path::new(corpus);
    let mut manifest: Manifest = serde_json::from_slice(&fs::read(corpus.join("manifest.json"))?)?;
    let taxonomy: TaxonomySnapshot =
        serde_json::from_slice(&fs::read(corpus.join("taxonomy.json"))?)?;
    let mut examples: Vec<Example> = fs::read_to_string(corpus.join("inputs.jsonl"))?
        .lines()
        .filter(|line| !line.trim().is_empty())
        .map(serde_json::from_str)
        .collect::<std::result::Result<_, _>>()?;
    if manifest.split != "synthetic"
        || manifest.model != "jev-1.13.0"
        || manifest.task != Task::JobDescription
        || manifest.language != "en"
        || manifest.independently_labelled
        || examples
            .iter()
            .any(|e| e.response.is_some() || e.record.is_some() || e.latency_ms != 0)
    {
        return Err("use the shared synthetic baseline manifest and unrecorded inputs".into());
    }
    let corpus_digest = hash(&serde_json::to_vec(&(&manifest, &taxonomy, &examples))?);
    manifest.model = MODEL.into();
    // Validate labels, IDs, rubric, cutoffs and snapshot before any hosted call.
    evaluate(manifest.clone(), &taxonomy, &examples)?;
    let mut requests = contracts(&examples[0].source);
    let contract_count = requests.len();
    for e in &examples {
        requests.push(learning::request(
            &e.source,
            &taxonomy,
            &e.candidates,
            manifest.task,
        )?);
    }

    let (tokens, nanodollars) = paired_budget(requests.iter().map(|r| r.questions.len()).sum())?;
    eprintln!(
        "Both pins: {} calls, at most {tokens} input tokens, USD {:.9} of 1.00.",
        2 * requests.len(),
        nanodollars as f64 / 1e9
    );
    match (action.as_str(), rest) {
        ("preview", []) => {
            println!("{}", serde_json::to_string_pretty(&requests)?);
        }
        ("record-approved-synthetic", [path]) => {
            let key = std::env::var("ALEXANDRIA_JEV_API_KEY")
                .ok()
                .filter(|s| !s.trim().is_empty())
                .ok_or("ALEXANDRIA_JEV_API_KEY is required for recording")?;
            let client = reqwest::Client::builder()
                .https_only(true)
                .redirect(reqwest::redirect::Policy::none())
                .retry(reqwest::retry::never())
                .connect_timeout(Duration::from_secs(2))
                .timeout(Duration::from_secs(5))
                .build()?;
            let config = Config::default();
            let payloads: Vec<_> = requests
                .iter()
                .map(Request::encode)
                .collect::<std::result::Result<_, _>>()?;
            if payloads.iter().map(|b| b.len() + 1024).sum::<usize>() > config.hourly_token_budget {
                return Err("requests exceed the decision client budget".into());
            }
            let mut out = File::create_new(path)?;
            writeln!(out, "{}", serde_json::to_string(&corpus_digest)?)?;
            let mut failed = false;
            for bytes in payloads {
                let request_digest = hash(&bytes);
                let start = Instant::now();
                let result = capture(&client, &config.endpoint, &key, bytes)
                    .await
                    .map_err(|e| e.to_string());
                let latency_ms = start.elapsed().as_millis().try_into()?;
                failed |= result.is_err();
                serde_json::to_writer(
                    &mut out,
                    &Attempt {
                        request_digest,
                        latency_ms,
                        result,
                    },
                )?;
                writeln!(out)?;
            }
            if failed {
                return Err("capture contains failed provider calls; replay for counts".into());
            }
        }
        ("replay", [path]) => {
            let mut lines = BufReader::new(File::open(path)?).lines();
            let header = lines.next().ok_or("empty recording")??;
            if serde_json::from_str::<String>(&header)? != corpus_digest {
                return Err("recording belongs to a different evaluation corpus".into());
            }
            let mut failed = false;
            for (i, request) in requests.iter().enumerate() {
                let line = lines.next().ok_or("incomplete recording")??;
                let attempt: Attempt = serde_json::from_str(&line)?;
                attempt.check_request(request)?;
                let response = attempt
                    .result
                    .ok()
                    .and_then(|raw| serde_json::from_str::<Response>(&raw).ok());
                let valid = response
                    .as_ref()
                    .is_some_and(|r| request.validate(r).is_ok());
                failed |= !valid;
                if i >= contract_count {
                    let example = &mut examples[i - contract_count];
                    example.response = response;
                    example.latency_ms = attempt.latency_ms;
                } else {
                    if let Some(response) = response.as_ref().filter(|_| valid) {
                        // Test the alternate pin against the actual, unedited reply.
                        let mut other = request.clone();
                        other.model = if MODEL == "jev-1.14.0" {
                            "jev-1.13.0"
                        } else {
                            "jev-1.14.0"
                        }
                        .into();
                        if other.validate(response).is_ok() {
                            return Err(
                                "contract accepted a provider reply for the other pin".into()
                            );
                        }
                    }
                    eprintln!(
                        "contract #{}: {}",
                        i + 1,
                        if valid { "pass" } else { "fail" }
                    );
                }
            }
            if lines.next().is_some() {
                return Err("unexpected extra recording".into());
            }
            let report = evaluate(manifest.clone(), &taxonomy, &examples)?;
            fs::write(
                Path::new(stage).join("manifest.json"),
                serde_json::to_vec(&manifest)?,
            )?;
            let mut out = File::create(Path::new(stage).join("examples.jsonl"))?;
            for e in &examples {
                serde_json::to_writer(&mut out, e)?;
                writeln!(out)?;
            }
            if failed || report.invalid_or_failed > 0 {
                return Err("one or more recorded cases failed".into());
            }
        }
        _ => {
            return Err(
                "use preview, record-approved-synthetic or replay with the documented arguments"
                    .into(),
            )
        }
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn capture_preserves_incompatible_bodies_for_offline_review() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let body = "  malformed fixture for transport test only\n";
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let server = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.unwrap();
            let mut bytes = [0; 1024];
            assert!(stream.read(&mut bytes).await.unwrap() > 0);
            let reply = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            stream.write_all(reply.as_bytes()).await.unwrap();
        });
        let raw = capture(&reqwest::Client::new(), &url, "local-test-key", vec![])
            .await
            .unwrap();
        assert_eq!(raw, body);
        server.await.unwrap();
    }

    #[test]
    fn both_pins_are_reserved_before_recording() {
        assert_eq!(paired_budget(21).unwrap(), (2_752_512, 115_605_504));
        assert!(paired_budget(182).is_err());
    }

    #[test]
    fn replay_requires_the_digest_of_the_exact_request() {
        let request = contracts("Job description").remove(0);
        let mut attempt = Attempt {
            request_digest: hash(&request.encode().unwrap()),
            latency_ms: 0,
            result: Err("no provider response".into()),
        };
        assert!(attempt.check_request(&request).is_ok());
        assert!(attempt
            .check_request(&contracts("Job description")[1])
            .is_err());
        attempt.request_digest.clear();
        assert!(attempt.check_request(&request).is_err());
    }
}
