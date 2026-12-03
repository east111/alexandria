//! The Chart Maker expression language, y = f(x).
//!
//! A port of the screen's parser (`../chart-maker/ui/expr.js`); both must
//! agree with the shared `../chart-maker/expr-vectors.json`, including the
//! error messages and their character positions.
//!
//! Grammar, loosest first: `+ −`, then `× ÷` and implicit products (`2x`,
//! `2sin(x)`, `(x+1)(x−1)`), then unary minus (so `-x^2` is −(x²)), then
//! right-associative `^` (`2^3^2` is 512), then `n!`. `√` takes the operand
//! right after it (`√x^2` is (√x)²). Display symbols and ASCII both work.
//!
//! Maths goes through `libm` and mirrors JavaScript's `Math` where the two
//! differ (`pow` with a NaN or infinite exponent), so the grader and the
//! screen disagree only in the last bits, never in what is defined.

use alloc::boxed::Box;
use alloc::format;
use alloc::string::String;
use alloc::vec::Vec;
use core::f64::consts::PI;

/// Degrees or radians for sin/cos/tan input and asin/acos/atan output.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Angle {
    Rad,
    Deg,
}

/// A parse error: what is missing, and where (a character index).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExprError {
    pub message: String,
    pub at: usize,
}

fn err<T>(message: String, at: usize) -> Result<T, ExprError> {
    Err(ExprError { message, at })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Func {
    Sin,
    Cos,
    Tan,
    Asin,
    Acos,
    Atan,
    Ln,
    Log,
    Exp,
    Sqrt,
    Abs,
}

/// Names, longest first, so `exp` wins over `e` and `asin` over `sin`.
const NAMES: [&str; 15] = [
    "asin", "acos", "atan", "sqrt", "root", "sin", "cos", "tan", "log", "exp", "abs", "ln", "pi",
    "e", "x",
];

#[derive(Debug, Clone, Copy, PartialEq)]
enum Kind {
    Num(f64),
    X,
    Fn(Option<Func>), // None is root(n, x)
    Sqrt,
    Open,
    Close,
    Comma,
    Bang,
    Op(char),
}

#[derive(Debug, Clone)]
struct Token {
    kind: Kind,
    text: String,
    at: usize,
}

fn func(name: &str) -> Option<Func> {
    Some(match name {
        "sin" => Func::Sin,
        "cos" => Func::Cos,
        "tan" => Func::Tan,
        "asin" => Func::Asin,
        "acos" => Func::Acos,
        "atan" => Func::Atan,
        "ln" => Func::Ln,
        "log" => Func::Log,
        "exp" => Func::Exp,
        "sqrt" => Func::Sqrt,
        "abs" => Func::Abs,
        _ => return None,
    })
}

fn operator(ch: char) -> Option<char> {
    Some(match ch {
        '+' => '+',
        '-' | '−' | '–' => '-',
        '*' | '×' | '·' => '*',
        '/' | '÷' => '/',
        '^' => '^',
        _ => return None,
    })
}

fn name_at(src: &[char], i: usize) -> Option<&'static str> {
    NAMES.iter().copied().find(|name| {
        name.len() <= src.len() - i
            && name
                .chars()
                .zip(&src[i..])
                .all(|(n, c)| c.to_ascii_lowercase() == n)
    })
}

/// Digits with at most one point (`007`, `1.`, `.5`), read as JavaScript's
/// `Number` does. Rewritten as a JSON number and read by `serde_json`, which
/// the grader carries anyway; `str::parse` would add 13 kB to the wasm.
fn number(t: &str) -> f64 {
    let (int, frac) = t.split_once('.').unwrap_or((t, ""));
    let int = int.trim_start_matches('0');
    let int = if int.is_empty() { "0" } else { int };
    let json = if frac.is_empty() {
        String::from(int)
    } else {
        format!("{int}.{frac}")
    };
    serde_json::from_str(&json).unwrap_or(f64::NAN)
}

fn tokenize(src: &[char]) -> Result<Vec<Token>, ExprError> {
    let mut tokens = Vec::new();
    let mut i = 0;
    let text = |a: usize, b: usize| src[a..b].iter().collect::<String>();
    while i < src.len() {
        let ch = src[i];
        let at = i;
        let kind = if ch.is_whitespace() {
            i += 1;
            continue;
        } else if ch.is_ascii_digit() || ch == '.' {
            while i < src.len() && (src[i].is_ascii_digit() || src[i] == '.') {
                i += 1;
            }
            let t = text(at, i);
            if t.matches('.').count() > 1 {
                return err("one decimal point per number".into(), at);
            }
            if t == "." {
                return err("a digit after the decimal point".into(), at);
            }
            Kind::Num(number(&t))
        } else if ch.is_ascii_alphabetic() {
            let Some(name) = name_at(src, i) else {
                let mut j = i;
                while j < src.len() && src[j].is_ascii_alphabetic() {
                    j += 1;
                }
                return err(format!("unknown name {}", text(i, j)), at);
            };
            i += name.len();
            match name {
                "x" => Kind::X,
                "pi" => Kind::Num(PI),
                "e" => Kind::Num(core::f64::consts::E),
                _ => Kind::Fn(func(name)),
            }
        } else {
            i += 1;
            match ch {
                'π' => Kind::Num(PI),
                '√' => Kind::Sqrt,
                '(' => Kind::Open,
                ')' => Kind::Close,
                ',' => Kind::Comma,
                '!' => Kind::Bang,
                _ => match operator(ch) {
                    Some(op) => Kind::Op(op),
                    None => return err(format!("unexpected {ch}"), at),
                },
            }
        };
        tokens.push(Token {
            kind,
            text: text(at, i),
            at,
        });
    }
    Ok(tokens)
}

#[derive(Debug, Clone)]
enum Node {
    Num(f64),
    X,
    Neg(Box<Node>),
    Fact(Box<Node>),
    Bin(char, Box<Node>, Box<Node>),
    Call(Func, Box<Node>),
    Root(Box<Node>, Box<Node>),
}

struct Parser {
    tokens: Vec<Token>,
    pos: usize,
    end: usize,
}

impl Parser {
    fn peek(&self) -> Option<&Token> {
        self.tokens.get(self.pos)
    }

    fn kind(&self) -> Option<Kind> {
        self.peek().map(|t| t.kind)
    }

    fn is_op(&self, ops: &[char]) -> bool {
        matches!(self.kind(), Some(Kind::Op(op)) if ops.contains(&op))
    }

    fn here(&self) -> usize {
        self.peek().map_or(self.end, |t| t.at)
    }

    fn sum(&mut self) -> Result<Node, ExprError> {
        let mut left = self.product()?;
        while let Some(Kind::Op(op @ ('+' | '-'))) = self.kind() {
            self.pos += 1;
            left = Node::Bin(op, Box::new(left), Box::new(self.product()?));
        }
        Ok(left)
    }

    /// Tokens that can start an operand directly after another.
    fn starts_implicit(&self) -> bool {
        matches!(
            self.kind(),
            Some(Kind::Num(_) | Kind::X | Kind::Fn(_) | Kind::Sqrt | Kind::Open)
        )
    }

    fn product(&mut self) -> Result<Node, ExprError> {
        let mut left = self.unary()?;
        loop {
            if let Some(Kind::Op(op @ ('*' | '/'))) = self.kind() {
                self.pos += 1;
                left = Node::Bin(op, Box::new(left), Box::new(self.unary()?));
            } else if self.starts_implicit() {
                let prev = &self.tokens[self.pos - 1];
                let next = &self.tokens[self.pos];
                if is_number(prev) && is_number(next) {
                    return err(
                        format!("an operator between {} and {}", prev.text, next.text),
                        next.at,
                    );
                }
                left = Node::Bin('*', Box::new(left), Box::new(self.power()?));
            } else {
                return Ok(left);
            }
        }
    }

    /// Unary minus sits below ^, so -x^2 is -(x^2).
    fn unary(&mut self) -> Result<Node, ExprError> {
        if self.is_op(&['-']) {
            self.pos += 1;
            return Ok(Node::Neg(Box::new(self.unary()?)));
        }
        if self.is_op(&['+']) {
            self.pos += 1;
            return self.unary();
        }
        self.power()
    }

    /// Right-associative: 2^3^2 is 2^(3^2). The exponent may carry a sign.
    fn power(&mut self) -> Result<Node, ExprError> {
        let base = self.postfix()?;
        if self.is_op(&['^']) {
            self.pos += 1;
            return Ok(Node::Bin('^', Box::new(base), Box::new(self.unary()?)));
        }
        Ok(base)
    }

    fn postfix(&mut self) -> Result<Node, ExprError> {
        let mut arg = self.primary()?;
        while self.kind() == Some(Kind::Bang) {
            self.pos += 1;
            arg = Node::Fact(Box::new(arg));
        }
        Ok(arg)
    }

    fn close(&mut self) -> Result<(), ExprError> {
        match self.kind() {
            Some(Kind::Close) => {
                self.pos += 1;
                Ok(())
            }
            Some(Kind::Comma) => err("a comma only goes inside root(n, x)".into(), self.here()),
            _ => err("close the bracket".into(), self.here()),
        }
    }

    fn primary(&mut self) -> Result<Node, ExprError> {
        let Some(t) = self.peek().cloned() else {
            return Err(self.missing_operand());
        };
        match t.kind {
            Kind::Num(v) => {
                self.pos += 1;
                Ok(Node::Num(v))
            }
            Kind::X => {
                self.pos += 1;
                Ok(Node::X)
            }
            Kind::Sqrt => {
                self.pos += 1;
                Ok(Node::Call(Func::Sqrt, Box::new(self.primary()?)))
            }
            Kind::Open => {
                self.pos += 1;
                let inner = self.sum()?;
                self.close()?;
                Ok(inner)
            }
            Kind::Fn(f) => {
                self.pos += 1;
                if self.kind() != Some(Kind::Open) {
                    return err(
                        format!("an opening bracket after {}", t.text.to_ascii_lowercase()),
                        self.here(),
                    );
                }
                self.pos += 1;
                let mut args = alloc::vec![self.sum()?];
                while self.kind() == Some(Kind::Comma) {
                    self.pos += 1;
                    args.push(self.sum()?);
                }
                self.close()?;
                let mut args = args.into_iter();
                let (first, second) = (args.next(), args.next());
                match (f, first, second, args.next()) {
                    (None, Some(n), Some(v), None) => Ok(Node::Root(Box::new(n), Box::new(v))),
                    (None, ..) => err("root needs two values: root(n, x)".into(), t.at),
                    (Some(f), Some(a), None, None) => Ok(Node::Call(f, Box::new(a))),
                    (Some(_), ..) => err(
                        format!("{} takes one value", t.text.to_ascii_lowercase()),
                        t.at,
                    ),
                }
            }
            _ => Err(self.missing_operand()),
        }
    }

    /// Say what the operand should follow, or failing that, precede.
    fn missing_operand(&self) -> ExprError {
        let at = self.here();
        let message = match self.pos.checked_sub(1).map(|p| &self.tokens[p]) {
            Some(prev) if prev.kind == Kind::Open => "a number or x inside the brackets".into(),
            Some(prev) => format!("a number or x after {}", prev.text),
            None => format!(
                "a number or x before {}",
                self.peek().map_or("", |t| t.text.as_str())
            ),
        };
        ExprError { message, at }
    }
}

/// A literal number (not π or e), for the "2 3" error.
fn is_number(t: &Token) -> bool {
    matches!(t.kind, Kind::Num(_)) && t.text.starts_with(|c: char| c.is_ascii_digit() || c == '.')
}

/// A compiled function of x.
#[derive(Debug, Clone)]
pub struct Expr {
    root: Node,
    deg: bool,
}

/// Parse `source` once; evaluate many times with [`Expr::eval`].
pub fn compile(source: &str, angle: Angle) -> Result<Expr, ExprError> {
    let src: Vec<char> = source.chars().collect();
    let tokens = tokenize(&src)?;
    if tokens.is_empty() {
        return err("type a function of x".into(), 0);
    }
    let mut p = Parser {
        tokens,
        pos: 0,
        end: src.len(),
    };
    let root = p.sum()?;
    if p.pos < p.tokens.len() {
        return match p.kind() {
            Some(Kind::Close) => err("no bracket to close here".into(), p.here()),
            Some(Kind::Comma) => err("a comma only goes inside root(n, x)".into(), p.here()),
            _ => Err(p.missing_operand()),
        };
    }
    Ok(Expr {
        root,
        deg: angle == Angle::Deg,
    })
}

const DEG: f64 = PI / 180.0;

impl Expr {
    /// f(x); NaN or ±infinity where f is undefined.
    pub fn eval(&self, x: f64) -> f64 {
        self.node(&self.root, x)
    }

    fn node(&self, n: &Node, x: f64) -> f64 {
        match n {
            Node::Num(v) => *v,
            Node::X => x,
            Node::Neg(a) => -self.node(a, x),
            Node::Fact(a) => factorial(self.node(a, x)),
            Node::Bin(op, l, r) => {
                let (a, b) = (self.node(l, x), self.node(r, x));
                match op {
                    '+' => a + b,
                    '-' => a - b,
                    '*' => a * b,
                    '/' => a / b,
                    _ => pow(a, b),
                }
            }
            Node::Root(n, v) => root(self.node(n, x), self.node(v, x)),
            Node::Call(f, a) => {
                let a = self.node(a, x);
                let trig_in = if self.deg { a * DEG } else { a };
                let trig_out = |v: f64| if self.deg { v / DEG } else { v };
                match f {
                    Func::Sin => libm::sin(trig_in),
                    Func::Cos => libm::cos(trig_in),
                    Func::Tan => libm::tan(trig_in),
                    Func::Asin => trig_out(libm::asin(a)),
                    Func::Acos => trig_out(libm::acos(a)),
                    Func::Atan => trig_out(libm::atan(a)),
                    Func::Ln => libm::log(a),
                    Func::Log => libm::log10(a),
                    Func::Exp => libm::exp(a),
                    Func::Sqrt => libm::sqrt(a),
                    Func::Abs => libm::fabs(a),
                }
            }
        }
    }
}

/// `Math.pow`: unlike C's `pow`, a NaN exponent, or ±1 to an infinite
/// power, is NaN.
fn pow(a: f64, b: f64) -> f64 {
    if b.is_nan() || (b.is_infinite() && libm::fabs(a) == 1.0) {
        return f64::NAN;
    }
    libm::pow(a, b)
}

fn is_integer(n: f64) -> bool {
    n.is_finite() && libm::trunc(n) == n
}

/// Lanczos approximation (g = 7), reflected below 0.5.
const LANCZOS: [f64; 9] = [
    0.9999999999998099,
    676.5203681218851,
    -1259.1392167224028,
    771.3234287776531,
    -176.6150291621406,
    12.507343278686905,
    -0.13857109526572012,
    9.984369578019572e-6,
    1.5056327351493116e-7,
];

fn gamma(z: f64) -> f64 {
    if z < 0.5 {
        return PI / (libm::sin(PI * z) * gamma(1.0 - z));
    }
    let z = z - 1.0;
    let mut a = LANCZOS[0];
    let t = z + 7.5;
    for (i, c) in LANCZOS.iter().enumerate().skip(1) {
        a += c / (z + i as f64);
    }
    libm::sqrt(2.0 * PI) * pow(t, z + 0.5) * libm::exp(-t) * a
}

/// n! exactly for whole numbers, gamma(n + 1) between them; undefined at
/// negative integers.
fn factorial(n: f64) -> f64 {
    if is_integer(n) {
        if n < 0.0 {
            return f64::NAN;
        }
        if n > 170.0 {
            return f64::INFINITY;
        }
        let mut p = 1.0;
        let mut i = 2.0;
        while i <= n {
            p *= i;
            i += 1.0;
        }
        return p;
    }
    gamma(n + 1.0)
}

/// Real nth root: odd roots of negatives stay real.
fn root(n: f64, v: f64) -> f64 {
    if v < 0.0 && is_integer(n) && n % 2.0 != 0.0 {
        return -pow(-v, 1.0 / n);
    }
    pow(v, 1.0 / n)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    const VECTORS: &str = include_str!("../../chart-maker/expr-vectors.json");

    fn close(got: f64, want: f64, tol: f64) -> bool {
        let scale = if want.abs() > 1.0 { want.abs() } else { 1.0 };
        (got - want).abs() <= tol * scale
    }

    #[test]
    fn numbers_read_like_javascript_number() {
        let value = |src: &str| compile(src, Angle::Rad).unwrap().eval(0.0);
        assert_eq!(value("007"), 7.0);
        assert_eq!(value("1."), 1.0);
        assert_eq!(value(".5"), 0.5);
        assert_eq!(value("00.25"), 0.25);
        assert_eq!(value("0.1"), 0.1);
        assert_eq!(value("3.141592653589793"), core::f64::consts::PI);
        assert_eq!(
            value("123456789012345678901234567890"),
            1.2345678901234568e29
        );
    }

    #[test]
    fn shared_vectors_pass() {
        let file: Value = serde_json::from_str(VECTORS).unwrap();
        let tol = file["tolerance"].as_f64().unwrap();
        let vectors = file["vectors"].as_array().unwrap();
        assert!(vectors.len() > 90);
        let mut failures = std::vec::Vec::new();
        for v in vectors {
            let src = v["expr"].as_str().unwrap();
            let x = v["x"].as_f64().unwrap_or(0.0);
            let angle = match v["angle"].as_str() {
                Some("deg") => Angle::Deg,
                _ => Angle::Rad,
            };
            let compiled = compile(src, angle);
            if let Some(message) = v["error"].as_str() {
                let want = ExprError {
                    message: message.into(),
                    at: v["at"].as_u64().unwrap() as usize,
                };
                if compiled.as_ref().err() != Some(&want) {
                    failures.push(std::format!(
                        "{src:?}: want error {want:?}, got {compiled:?}"
                    ));
                }
                continue;
            }
            let got = match compiled {
                Ok(f) => f.eval(x),
                Err(e) => {
                    failures.push(std::format!("{src:?}: unexpected error {e:?}"));
                    continue;
                }
            };
            let ok = match v["value"].as_f64() {
                Some(want) => close(got, want, tol),
                None => !got.is_finite(),
            };
            if !ok {
                failures.push(std::format!(
                    "{src:?} at x={x}: want {}, got {got}",
                    v["value"]
                ));
            }
        }
        assert!(failures.is_empty(), "{}", failures.join("\n"));
    }
}
