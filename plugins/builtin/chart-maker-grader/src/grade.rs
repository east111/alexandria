//! Match-the-graph: compare two functions at fixed sample points.

use alloc::vec::Vec;

use crate::expr::Expr;

/// Grid intervals across the range. Each interval also gets one jittered
/// point, so 2 × 200 + 1 = 401 samples in all.
pub const INTERVALS: usize = 200;
/// Values agree when |a − b| ≤ ABS_TOL + REL_TOL × max(|a|, |b|).
pub const REL_TOL: f64 = 1e-6;
pub const ABS_TOL: f64 = 1e-9;
/// Golden-ratio conjugate: fractional parts of its multiples spread evenly
/// over (0, 1) and never land on round numbers, without any randomness.
const JITTER: f64 = 0.618_033_988_749_894_9;

/// The sample points, left to right: the grid points `x_min + i·step`
/// (computed so round ranges give exact grid values) with one fixed,
/// irregularly placed point inside each interval.
pub fn sample_points(x_min: f64, x_max: f64) -> Vec<f64> {
    let n = INTERVALS as f64;
    let grid = |i: usize| (x_min * (n - i as f64) + x_max * i as f64) / n;
    let mut points = Vec::with_capacity(2 * INTERVALS + 1);
    for i in 0..INTERVALS {
        let (a, b) = (grid(i), grid(i + 1));
        let f = (i + 1) as f64 * JITTER;
        points.push(a);
        points.push(a + (f - libm::floor(f)) * (b - a));
    }
    points.push(grid(INTERVALS));
    points
}

/// Where the two functions first disagree. `None` marks an undefined value.
#[derive(Debug, Clone, PartialEq)]
pub struct Mismatch {
    pub x: f64,
    pub expected: Option<f64>,
    pub got: Option<f64>,
}

/// The outcome of comparing a submission with the target.
#[derive(Debug, Clone, PartialEq)]
pub enum Comparison {
    Match,
    Differ(Mismatch),
    /// The target has no defined value anywhere in the range.
    TargetUndefined,
}

fn defined(v: f64) -> Option<f64> {
    v.is_finite().then_some(v)
}

fn agree(a: f64, b: f64) -> bool {
    let scale = libm::fmax(libm::fabs(a), libm::fabs(b));
    libm::fabs(a - b) <= ABS_TOL + REL_TOL * scale
}

/// Compare `got` with the target moved by `(shift_x, shift_y)`, i.e. with
/// `target(x − shift_x) + shift_y`. They match when both are undefined at
/// the same sample points and agree within tolerance at all the others.
pub fn compare(target: &Expr, shift: (f64, f64), got: &Expr, x_min: f64, x_max: f64) -> Comparison {
    let mut target_defined = false;
    let mut first = None;
    for x in sample_points(x_min, x_max) {
        let expected = defined(target.eval(x - shift.0) + shift.1);
        let value = defined(got.eval(x));
        target_defined |= expected.is_some();
        let ok = match (expected, value) {
            (Some(a), Some(b)) => agree(a, b),
            (None, None) => true,
            _ => false,
        };
        if !ok && first.is_none() {
            first = Some(Mismatch {
                x,
                expected,
                got: value,
            });
        }
    }
    match first {
        _ if !target_defined => Comparison::TargetUndefined,
        Some(m) => Comparison::Differ(m),
        None => Comparison::Match,
    }
}
