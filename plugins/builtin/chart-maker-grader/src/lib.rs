//! Alexandria Chart Maker grader: match the graph.
//!
//! Compiles to `wasm32-unknown-unknown` and runs inside the host's
//! deterministic Wasmtime sandbox, exactly like the MCQ grader.
//!
//! ABI v1 (frozen):
//!
//! ```text
//! (export "alex_alloc"   (func (param i32) (result i32)))
//! (export "alex_dealloc" (func (param i32 i32)))
//! (export "alex_grade"   (func (param i32 i32) (result i64)))
//! (export "alex_probe"   (func (param i32 i32) (result i64)))  ; optional
//! ```
//!
//! Grade input:
//!
//! ```json
//! {
//!   "version": "1",
//!   "content": { "target": "2sin(x)", "x_min": -10, "x_max": 10,
//!                "angle": "rad", "target_shift": { "x": 0, "y": 0 } },
//!   "submission": { "expression": "sin(x)+sin(x)" }
//! }
//! ```
//!
//! Only `target` is required; it may also sit in `content.grader_private`,
//! whose keys win over top-level ones. `x_min`/`x_max` default to −10/10,
//! `angle` to `"rad"`, and `target_shift` (set by probes) to no shift: the
//! expected function is `target(x − shift.x) + shift.y`.
//!
//! Output: `{"version":"1","score":1|0,"details":{"matched":bool,
//! "samples":401,"mismatch":{"x","expected","got"}|null}}`, where an
//! undefined value is `null`. Bad input is a score of 0 with
//! `details.error` (plus `field` and `at` for an expression that does not
//! parse), never a trap.
//!
//! Determinism: no clock, RNG or imports. Sample points are fixed; maths is
//! pure-Rust `libm`.

#![cfg_attr(not(test), no_std)]

extern crate alloc;

pub mod expr;
pub mod grade;

use alloc::format;
use alloc::string::String;
use alloc::vec::Vec;

use serde::{Deserialize, Serialize};

use expr::{Angle, Expr};
use grade::Comparison;

// Envelopes are plain derived structs, kept few: `serde_json::Value` would
// add about 20 kB to the wasm, and each derived struct a kilobyte or more.

/// The grade envelope, and the probe envelope, which adds `seed`.
#[derive(Deserialize)]
struct Envelope {
    version: String,
    content: Fields,
    #[serde(default)]
    submission: SubmissionIn,
    #[serde(default)]
    seed: u64,
}

/// The challenge fields. `grader_private` may carry any of them; its values
/// win over the top-level ones.
#[derive(Deserialize, Default)]
struct Fields {
    target: Option<String>,
    x_min: Option<f64>,
    x_max: Option<f64>,
    angle: Option<String>,
    target_shift: Option<Shift>,
    grader_private: Option<alloc::boxed::Box<Fields>>,
}

#[derive(Deserialize, Serialize, Default, Clone, Copy)]
struct Shift {
    #[serde(default)]
    x: f64,
    #[serde(default)]
    y: f64,
}

#[derive(Deserialize, Default)]
struct SubmissionIn {
    expression: Option<String>,
}

#[derive(Serialize)]
struct ScoreRecord {
    version: &'static str,
    score: f64,
    details: Details,
}

/// A comparison fills `samples` and `mismatch` (null on a match); a failure
/// fills `error`, and `field` and `at` for an expression that does not parse.
#[derive(Serialize, Default)]
struct Details {
    matched: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    samples: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    mismatch: Option<Option<MismatchOut>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    field: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    at: Option<usize>,
}

#[derive(Serialize)]
struct MismatchOut {
    x: f64,
    expected: Option<f64>,
    got: Option<f64>,
}

/// Why grading stopped: the message, and for an expression that does not
/// parse, which field and where.
struct Failure {
    error: String,
    field: Option<&'static str>,
    at: Option<usize>,
}

impl From<String> for Failure {
    fn from(error: String) -> Self {
        Failure {
            error,
            field: None,
            at: None,
        }
    }
}

impl From<&str> for Failure {
    fn from(error: &str) -> Self {
        String::from(error).into()
    }
}

/// A validated challenge, ready to compare against.
struct Ready {
    target_source: String,
    target: Expr,
    shift: (f64, f64),
    angle: Angle,
    x_min: f64,
    x_max: f64,
}

fn parse(field: &'static str, source: &str, angle: Angle) -> Result<Expr, Failure> {
    expr::compile(source, angle).map_err(|e| Failure {
        error: format!("{field}: {}", e.message),
        field: Some(field),
        at: Some(e.at),
    })
}

fn challenge(content: Fields) -> Result<Ready, Failure> {
    let private = content.grader_private.map(|p| *p).unwrap_or_default();
    let target = private
        .target
        .or(content.target)
        .ok_or("invalid content: missing target")?;
    let x_min = private.x_min.or(content.x_min).unwrap_or(-10.0);
    let x_max = private.x_max.or(content.x_max).unwrap_or(10.0);
    let angle = match private.angle.or(content.angle).as_deref() {
        None | Some("rad") => Angle::Rad,
        Some("deg") => Angle::Deg,
        Some(other) => return Err(format!("unknown angle unit '{other}'").into()),
    };
    if !(x_min.is_finite() && x_max.is_finite() && x_min < x_max) {
        return Err("x_min must be below x_max".into());
    }
    let shift = private
        .target_shift
        .or(content.target_shift)
        .unwrap_or_default();
    if !(shift.x.is_finite() && shift.y.is_finite()) {
        return Err("target_shift must be finite".into());
    }
    Ok(Ready {
        target: parse("target", &target, angle)?,
        target_source: target,
        shift: (shift.x, shift.y),
        angle,
        x_min,
        x_max,
    })
}

fn grade_inner(bytes: &[u8]) -> Result<Details, Failure> {
    let input: Envelope = serde_json::from_slice(bytes).map_err(|e| {
        format!(
            "invalid grade input at line {} column {}",
            e.line(),
            e.column()
        )
    })?;
    if input.version != "1" {
        return Err(format!("unsupported input version '{}'", input.version).into());
    }
    let ready = challenge(input.content)?;
    let expression = input
        .submission
        .expression
        .ok_or("invalid submission: missing expression")?;
    let got = parse("expression", &expression, ready.angle)?;
    let samples = grade::sample_points(ready.x_min, ready.x_max).len();
    match grade::compare(&ready.target, ready.shift, &got, ready.x_min, ready.x_max) {
        Comparison::TargetUndefined => Err("the target is undefined across the whole range".into()),
        Comparison::Match => Ok(Details {
            matched: true,
            samples: Some(samples),
            mismatch: Some(None),
            ..Details::default()
        }),
        Comparison::Differ(m) => Ok(Details {
            samples: Some(samples),
            mismatch: Some(Some(MismatchOut {
                x: m.x,
                expected: m.expected,
                got: m.got,
            })),
            ..Details::default()
        }),
    }
}

/// Grade one JSON input envelope and return the JSON output envelope.
pub fn grade_json(bytes: &[u8]) -> Vec<u8> {
    let details = grade_inner(bytes).unwrap_or_else(|f| Details {
        error: Some(f.error),
        field: f.field,
        at: f.at,
        ..Details::default()
    });
    let record = ScoreRecord {
        version: "1",
        score: if details.matched { 1.0 } else { 0.0 },
        details,
    };
    serde_json::to_vec(&record).unwrap_or_else(|_| {
        br#"{"version":"1","score":0.0,"details":{"error":"serialize"}}"#.to_vec()
    })
}

unsafe fn read_input(ptr: i32, len: i32) -> Vec<u8> {
    if ptr <= 0 || len <= 0 {
        return Vec::new();
    }
    core::slice::from_raw_parts(ptr as *const u8, len as usize).to_vec()
}

/// Pack an output buffer as `(ptr << 32) | len` and leak it for the host.
fn pack_output(bytes: Vec<u8>) -> i64 {
    let len = bytes.len() as i64;
    let ptr = bytes.as_ptr() as i64;
    core::mem::forget(bytes);
    ((ptr & 0xFFFF_FFFF) << 32) | (len & 0xFFFF_FFFF)
}

/// Host-callable allocator: a buffer the host may write `len` bytes into.
#[no_mangle]
pub extern "C" fn alex_alloc(len: i32) -> i32 {
    if len <= 0 {
        return 0;
    }
    let mut buf: Vec<u8> = Vec::with_capacity(len as usize);
    let ptr = buf.as_mut_ptr();
    core::mem::forget(buf);
    ptr as i32
}

/// Frees a buffer from `alex_alloc` (each grade runs in a fresh instance,
/// so the host does not need to call this).
///
/// # Safety
/// `ptr`/`len` must come from a prior `alex_alloc(len)` call.
#[no_mangle]
pub unsafe extern "C" fn alex_dealloc(ptr: i32, len: i32) {
    if ptr <= 0 || len <= 0 {
        return;
    }
    let _ = Vec::from_raw_parts(ptr as *mut u8, len as usize, len as usize);
}

/// Reads `len` bytes at `ptr`, grades, and returns `(out_ptr << 32) | out_len`.
#[no_mangle]
pub extern "C" fn alex_grade(ptr: i32, len: i32) -> i64 {
    // SAFETY: the host wrote `len` bytes at `ptr` via `alex_alloc`.
    let input = unsafe { read_input(ptr, len) };
    pack_output(grade_json(&input))
}

/// Horizontal and vertical moves a probe picks from; `seed % 30` chooses
/// the first one tried.
const SHIFT_X: [f64; 6] = [1.0, -1.0, 2.0, -2.0, 3.0, -3.0];
const SHIFT_Y: [f64; 5] = [1.0, -1.0, 2.0, -2.0, 0.0];
const PROBE_TIME_BOX_MS: u64 = 60_000;

#[derive(Serialize)]
struct ProbeRecord {
    version: &'static str,
    question: Option<Question>,
    expectation: Option<Expectation>,
    time_box_ms: u64,
    pass_score: f64,
}

/// What the learner sees: the move, their own expression to start from,
/// and the chart settings. Never the target.
#[derive(Serialize)]
struct Question {
    probe: &'static str,
    prompt: String,
    shift: Shift,
    expression: String,
    x_min: f64,
    x_max: f64,
    angle: &'static str,
}

/// Private to the host; merged over the question for grading.
#[derive(Serialize)]
struct Expectation {
    target: String,
    target_shift: Shift,
}

fn units(n: f64, positive: &str, negative: &str) -> String {
    let k = libm::fabs(n) as u64;
    let unit = if k == 1 { "unit" } else { "units" };
    let way = if n > 0.0 { positive } else { negative };
    format!("{k} {unit} {way}")
}

fn shift_prompt(dx: f64, dy: f64) -> String {
    let horizontal = units(dx, "right", "left");
    if dy == 0.0 {
        format!("Move your graph {horizontal}.")
    } else {
        format!(
            "Move your graph {horizontal} and {}.",
            units(dy, "up", "down")
        )
    }
}

/// A probe asking the learner to move their graph: the expectation is the
/// target shifted by a seed-chosen whole-number move that actually changes
/// the learner's graph. `None` declines.
fn shift_probe(bytes: &[u8]) -> Option<ProbeRecord> {
    let input: Envelope = serde_json::from_slice(bytes).ok()?;
    if input.version != "1" {
        return None;
    }
    let ready = challenge(input.content).ok()?;
    let expression = input.submission.expression.unwrap_or_default();
    let learner = expr::compile(&expression, ready.angle).ok();
    let baseline = learner.as_ref().unwrap_or(&ready.target);
    let count = SHIFT_X.len() * SHIFT_Y.len();
    let start = (input.seed % count as u64) as usize;
    let (dx, dy) = (0..count)
        .map(|i| {
            let k = (start + i) % count;
            (SHIFT_X[k % SHIFT_X.len()], SHIFT_Y[k / SHIFT_X.len()])
        })
        .find(|&(dx, dy)| {
            let moved = (ready.shift.0 + dx, ready.shift.1 + dy);
            grade::compare(&ready.target, moved, baseline, ready.x_min, ready.x_max)
                != Comparison::Match
        })?;
    let angle = match ready.angle {
        Angle::Rad => "rad",
        Angle::Deg => "deg",
    };
    Some(ProbeRecord {
        version: "1",
        question: Some(Question {
            probe: "shift",
            prompt: shift_prompt(dx, dy),
            shift: Shift { x: dx, y: dy },
            expression,
            x_min: ready.x_min,
            x_max: ready.x_max,
            angle,
        }),
        expectation: Some(Expectation {
            target: ready.target_source,
            target_shift: Shift {
                x: ready.shift.0 + dx,
                y: ready.shift.1 + dy,
            },
        }),
        time_box_ms: PROBE_TIME_BOX_MS,
        pass_score: 1.0,
    })
}

/// Build the probe for one JSON probe envelope (`{"version":"1","content",
/// "submission","seed"}`) and return the JSON probe record.
pub fn probe_json(bytes: &[u8]) -> Vec<u8> {
    let record = shift_probe(bytes).unwrap_or(ProbeRecord {
        version: "1",
        question: None,
        expectation: None,
        time_box_ms: 0,
        pass_score: 1.0,
    });
    serde_json::to_vec(&record).unwrap_or_default()
}

/// Optional probe entry point; same calling convention as `alex_grade`.
#[no_mangle]
pub extern "C" fn alex_probe(ptr: i32, len: i32) -> i64 {
    // SAFETY: the host wrote `len` bytes at `ptr` via `alex_alloc`.
    let input = unsafe { read_input(ptr, len) };
    pack_output(probe_json(&input))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    fn grade(content: Value, submission: Value) -> Value {
        let input = serde_json::to_vec(&json!({
            "version": "1",
            "content": content,
            "submission": submission,
        }))
        .unwrap();
        serde_json::from_slice(&grade_json(&input)).unwrap()
    }

    fn matches(target: &str, expression: &str) -> bool {
        let out = grade(
            json!({ "target": target }),
            json!({ "expression": expression }),
        );
        assert!(out["details"].get("error").is_none(), "{out}");
        out["score"].as_f64().unwrap() == 1.0
    }

    #[test]
    fn equivalent_forms_match() {
        assert!(matches("2sin(x)", "sin(x)+sin(x)"));
        assert!(matches("x^2+2x+1", "(x+1)^2"));
        assert!(matches("tan(x)", "sin(x)/cos(x)"));
        assert!(matches("ln(x^2)", "2ln(abs(x))"));
        assert!(matches("√(x^2-1)", "sqrt((x-1)(x+1))"));
        assert!(matches("1/x", "x^-1"));
    }

    #[test]
    fn a_small_offset_does_not_match() {
        assert!(!matches("x^2", "x^2+0.1"));
        assert!(!matches("πx", "3.14x"));
    }

    #[test]
    fn domain_differences_fail() {
        assert!(!matches("sqrt(x)", "sqrt(abs(x))"));
        assert!(!matches("sqrt(abs(x))", "sqrt(x)"));
        assert!(!matches("ln(x)", "ln(abs(x))"));
    }

    #[test]
    fn a_mismatch_reports_the_first_differing_point() {
        let out = grade(
            json!({ "target": "x^2" }),
            json!({ "expression": "x^2+0.1" }),
        );
        assert_eq!(out["score"], 0.0);
        assert_eq!(out["details"]["matched"], false);
        assert_eq!(out["details"]["samples"], 401);
        assert_eq!(out["details"]["mismatch"]["x"], -10.0);
        assert_eq!(out["details"]["mismatch"]["expected"], 100.0);
        assert_eq!(out["details"]["mismatch"]["got"], 100.1);

        let domain = grade(
            json!({ "target": "sqrt(x)" }),
            json!({ "expression": "sqrt(abs(x))" }),
        );
        assert_eq!(domain["details"]["mismatch"]["x"], -10.0);
        assert_eq!(domain["details"]["mismatch"]["expected"], Value::Null);
        assert!(domain["details"]["mismatch"]["got"].as_f64().unwrap() > 3.16);
    }

    #[test]
    fn a_match_reports_the_samples() {
        let out = grade(json!({ "target": "x" }), json!({ "expression": "x" }));
        assert_eq!(
            out,
            json!({
                "version": "1",
                "score": 1.0,
                "details": { "matched": true, "samples": 401, "mismatch": null },
            })
        );
    }

    #[test]
    fn the_range_limits_where_functions_are_compared() {
        // abs(x) and x agree only for x ≥ 0.
        let content = |a: f64, b: f64| json!({ "target": "abs(x)", "x_min": a, "x_max": b });
        let sub = json!({ "expression": "x" });
        assert_eq!(grade(content(0.0, 5.0), sub.clone())["score"], 1.0);
        assert_eq!(grade(content(-1.0, 5.0), sub)["score"], 0.0);
    }

    #[test]
    fn degrees_apply_to_both_functions() {
        let content = json!({ "target": "sin(x)", "angle": "deg", "x_min": -360, "x_max": 360 });
        assert_eq!(
            grade(content.clone(), json!({ "expression": "cos(90-x)" }))["score"],
            1.0
        );
        assert_eq!(
            grade(content, json!({ "expression": "sin(180-x)" }))["score"],
            1.0
        );
        // In radians, cos(90 − x) is not sin(x).
        assert_eq!(
            grade(
                json!({ "target": "sin(x)" }),
                json!({ "expression": "cos(90-x)" })
            )["score"],
            0.0
        );
    }

    #[test]
    fn the_target_may_sit_in_grader_private() {
        let content = json!({ "x_min": 0, "grader_private": { "target": "sqrt(x)" } });
        assert_eq!(
            grade(content.clone(), json!({ "expression": "x^0.5" }))["score"],
            1.0
        );
        assert_eq!(grade(content, json!({ "expression": "x" }))["score"], 0.0);
    }

    #[test]
    fn a_target_shift_moves_the_expected_graph() {
        let content = json!({ "target": "x^2", "target_shift": { "x": 2, "y": -1 } });
        assert_eq!(
            grade(content.clone(), json!({ "expression": "(x-2)^2-1" }))["score"],
            1.0
        );
        assert_eq!(grade(content, json!({ "expression": "x^2" }))["score"], 0.0);
    }

    #[test]
    fn an_expression_that_does_not_parse_names_the_field_and_position() {
        let out = grade(json!({ "target": "x" }), json!({ "expression": "sin(x" }));
        assert_eq!(out["score"], 0.0);
        assert_eq!(out["details"]["error"], "expression: close the bracket");
        assert_eq!(out["details"]["field"], "expression");
        assert_eq!(out["details"]["at"], 5);

        let bad_target = grade(json!({ "target": "2+" }), json!({ "expression": "x" }));
        assert_eq!(bad_target["details"]["field"], "target");
    }

    #[test]
    fn bad_input_scores_zero_with_an_error() {
        let error = |content: Value, submission: Value| {
            let out = grade(content, submission);
            assert_eq!(out["score"], 0.0);
            out["details"]["error"].as_str().unwrap().to_owned()
        };
        let x = json!({ "expression": "x" });
        assert!(error(json!({}), x.clone()).starts_with("invalid content"));
        assert!(error(json!({ "target": "x" }), json!({})).starts_with("invalid submission"));
        assert_eq!(
            error(json!({ "target": "x", "x_min": 3, "x_max": 3 }), x.clone()),
            "x_min must be below x_max"
        );
        assert_eq!(
            error(json!({ "target": "x", "angle": "grad" }), x.clone()),
            "unknown angle unit 'grad'"
        );
        assert_eq!(
            error(json!({ "target": "sqrt(-1-x^2)" }), x.clone()),
            "the target is undefined across the whole range"
        );

        let v2 = serde_json::to_vec(&json!({ "version": "2", "content": {}, "submission": {} }));
        let out: Value = serde_json::from_slice(&grade_json(&v2.unwrap())).unwrap();
        assert_eq!(out["details"]["error"], "unsupported input version '2'");
        let junk: Value = serde_json::from_slice(&grade_json(b"not json")).unwrap();
        assert_eq!(junk["score"], 0.0);
    }

    #[test]
    fn grading_is_byte_identical_across_runs() {
        let input = serde_json::to_vec(&json!({
            "version": "1",
            "content": { "target": "x!", "x_min": -3, "x_max": 4 },
            "submission": { "expression": "x(x-1)!" },
        }))
        .unwrap();
        let first = grade_json(&input);
        for _ in 0..50 {
            assert_eq!(grade_json(&input), first);
        }
    }

    fn probe(content: Value, submission: Value, seed: u64) -> Value {
        let input = serde_json::to_vec(&json!({
            "version": "1",
            "content": content,
            "submission": submission,
            "seed": seed,
        }))
        .unwrap();
        serde_json::from_slice(&probe_json(&input)).unwrap()
    }

    /// Grade a probe response the way the host does: over question ∪
    /// expectation, the expectation winning.
    fn grade_probe(p: &Value, expression: &str) -> f64 {
        let mut content = p["question"].as_object().unwrap().clone();
        content.extend(p["expectation"].as_object().unwrap().clone());
        grade(Value::Object(content), json!({ "expression": expression }))["score"]
            .as_f64()
            .unwrap()
    }

    #[test]
    fn a_probe_asks_to_move_the_graph_and_grades_the_moved_function() {
        let content = json!({ "target": "x^2", "x_min": -5, "x_max": 5 });
        let p = probe(content, json!({ "expression": "x·x" }), 0);
        assert_eq!(p["version"], "1");
        assert_eq!(p["question"]["probe"], "shift");
        assert_eq!(
            p["question"]["prompt"],
            "Move your graph 1 unit right and 1 unit up."
        );
        assert_eq!(p["question"]["shift"], json!({ "x": 1.0, "y": 1.0 }));
        assert_eq!(p["question"]["expression"], "x·x");
        assert_eq!(p["question"]["x_min"], -5.0);
        assert!(
            p["question"].get("target").is_none(),
            "the target stays private"
        );
        assert_eq!(
            p["expectation"],
            json!({ "target": "x^2", "target_shift": { "x": 1.0, "y": 1.0 } })
        );
        assert_eq!(p["time_box_ms"], 60_000);
        assert_eq!(p["pass_score"], 1.0);

        assert_eq!(grade_probe(&p, "(x-1)^2+1"), 1.0);
        assert_eq!(grade_probe(&p, "x^2"), 0.0);
    }

    #[test]
    fn the_seed_picks_the_move() {
        let content = json!({ "target": "sin(x)" });
        let sub = json!({ "expression": "sin(x)" });
        let p = probe(content.clone(), sub.clone(), 7);
        assert_eq!(
            p["question"]["prompt"],
            "Move your graph 1 unit left and 1 unit down."
        );
        assert_eq!(grade_probe(&p, "sin(x+1)-1"), 1.0);
        assert_eq!(probe(content.clone(), sub.clone(), 7), p);
        assert_ne!(probe(content, sub, 8)["question"], p["question"]);
    }

    #[test]
    fn a_probe_skips_moves_that_leave_the_graph_unchanged() {
        // For y = x, moving 1 right and 1 up is the same line.
        let p = probe(json!({ "target": "x" }), json!({ "expression": "x" }), 0);
        assert_ne!(p["question"]["shift"], json!({ "x": 1.0, "y": 1.0 }));
        assert_eq!(grade_probe(&p, "x"), 0.0);
    }

    #[test]
    fn a_probe_declines_without_a_usable_target() {
        let declined = json!({
            "version": "1",
            "question": null,
            "expectation": null,
            "time_box_ms": 0,
            "pass_score": 1.0,
        });
        assert_eq!(probe(json!({ "target": "2+" }), json!({}), 0), declined);
        assert_eq!(probe(json!({}), json!({}), 0), declined);
        let junk: Value = serde_json::from_slice(&probe_json(b"[]")).unwrap();
        assert_eq!(junk, declined);
    }
}
