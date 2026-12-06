// Chart Maker expression language: y = f(x).
//
// compile(source, { angle: 'rad' | 'deg' }) parses once and returns
//   { ok: true, fn(x) -> number }  (NaN or ±Infinity where f is undefined)
//   { ok: false, error: { message, at } }  (message says what is missing; at is a character index)
// evaluate(source, x, opts) is the one-shot form: { ok: true, value } or the same error.
//
// Grammar, loosest first: + −, then × ÷ and implicit products (2x, 2sin(x), (x+1)(x−1)),
// then unary minus (so -x^2 is −(x²)), then right-associative ^ (2^3^2 is 512), then n!.
// √ takes the operand right after it (√x^2 is (√x)²). Display symbols and ASCII both work.
// The grader's Rust parser must agree with ../expr-vectors.json.

class ExprError extends Error {
  constructor(message, at) {
    super(message)
    this.at = at
  }
}

// Keyboard and display spellings of each operator.
const OPERATORS = {
  '+': '+',
  '-': '-',
  '−': '-',
  '–': '-',
  '*': '*',
  '×': '*',
  '·': '*',
  '/': '/',
  '÷': '/',
  '^': '^',
}

// One-argument functions; trig ones go through the angle unit.
const FUNCTIONS = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  sqrt: Math.sqrt,
  abs: Math.abs,
}
const CONSTANTS = { pi: Math.PI, e: Math.E }
// Longest first, so "exp" wins over "e" and "asin" over "sin".
const NAMES = [...Object.keys(FUNCTIONS), 'root', ...Object.keys(CONSTANTS), 'x'].sort(
  (a, b) => b.length - a.length,
)

function nameAt(source, i) {
  const rest = source.slice(i).toLowerCase()
  return NAMES.find((name) => rest.startsWith(name))
}

function tokenize(source) {
  const tokens = []
  let i = 0
  while (i < source.length) {
    const ch = source[i]
    const at = i
    if (/\s/.test(ch)) {
      i++
    } else if (/[0-9.]/.test(ch)) {
      while (i < source.length && /[0-9.]/.test(source[i])) i++
      const text = source.slice(at, i)
      if (text.split('.').length > 2) throw new ExprError('one decimal point per number', at)
      if (text === '.') throw new ExprError('a digit after the decimal point', at)
      tokens.push({ type: 'num', value: Number(text), text, at })
    } else if (/[a-z]/i.test(ch)) {
      const name = nameAt(source, i)
      if (!name) throw new ExprError(`unknown name ${source.slice(i).match(/^[a-z]+/i)[0]}`, at)
      if (name === 'x') tokens.push({ type: 'x', at })
      else if (name in CONSTANTS) tokens.push({ type: 'const', value: CONSTANTS[name], at })
      else tokens.push({ type: 'fn', name, at })
      i += name.length
    } else if (ch === 'π') {
      tokens.push({ type: 'const', value: Math.PI, at: i++ })
    } else if (ch === '√') {
      tokens.push({ type: 'sqrt', text: ch, at: i++ })
    } else if ('(),!'.includes(ch)) {
      tokens.push({ type: ch, text: ch, at: i++ })
    } else if (OPERATORS[ch]) {
      tokens.push({ type: 'op', value: OPERATORS[ch], text: ch, at: i++ })
    } else {
      throw new ExprError(`unexpected ${ch}`, at)
    }
  }
  return tokens
}

function parseTokens(tokens, end) {
  if (tokens.length === 0) throw new ExprError('type a function of x', 0)
  let pos = 0
  const peek = () => tokens[pos]
  const isOp = (...ops) => peek()?.type === 'op' && ops.includes(peek().value)
  const here = () => peek()?.at ?? end

  function sum() {
    let left = product()
    while (isOp('+', '-')) {
      const op = tokens[pos++].value
      left = { type: 'bin', op, left, right: product() }
    }
    return left
  }

  // Tokens that can start an operand directly after another: 2x, 2sin(x), (x+1)(x-1).
  const startsImplicit = () => ['num', 'x', 'const', 'fn', 'sqrt', '('].includes(peek()?.type)

  function product() {
    let left = unary()
    for (;;) {
      if (isOp('*', '/')) {
        const op = tokens[pos++].value
        left = { type: 'bin', op, left, right: unary() }
      } else if (startsImplicit()) {
        const prev = tokens[pos - 1]
        if (prev.type === 'num' && peek().type === 'num') {
          throw new ExprError(`an operator between ${prev.text} and ${peek().text}`, peek().at)
        }
        left = { type: 'bin', op: '*', left, right: power() }
      } else {
        return left
      }
    }
  }

  // Unary minus sits below ^, so -x^2 is -(x^2).
  function unary() {
    if (isOp('-')) {
      pos++
      return { type: 'neg', arg: unary() }
    }
    if (isOp('+')) {
      pos++
      return unary()
    }
    return power()
  }

  // Right-associative: 2^3^2 is 2^(3^2). The exponent may carry a sign.
  function power() {
    const base = postfix()
    if (isOp('^')) {
      pos++
      return { type: 'bin', op: '^', left: base, right: unary() }
    }
    return base
  }

  function postfix() {
    let arg = primary()
    while (peek()?.type === '!') {
      pos++
      arg = { type: 'fact', arg }
    }
    return arg
  }

  function close() {
    if (peek()?.type === ')') return pos++
    if (peek()?.type === ',') throw new ExprError('a comma only goes inside root(n, x)', here())
    throw new ExprError('close the bracket', here())
  }

  function primary() {
    const t = peek()
    switch (t?.type) {
      case 'num':
      case 'const':
        pos++
        return { type: 'num', value: t.value }
      case 'x':
        pos++
        return { type: 'x' }
      case 'sqrt':
        pos++
        return { type: 'call', name: 'sqrt', args: [primary()] }
      case '(': {
        pos++
        const inner = sum()
        close()
        return inner
      }
      case 'fn': {
        pos++
        if (peek()?.type !== '(') throw new ExprError(`an opening bracket after ${t.name}`, here())
        pos++
        const args = [sum()]
        while (peek()?.type === ',') {
          pos++
          args.push(sum())
        }
        close()
        if (t.name === 'root' && args.length !== 2) {
          throw new ExprError('root needs two values: root(n, x)', t.at)
        }
        if (t.name !== 'root' && args.length !== 1) {
          throw new ExprError(`${t.name} takes one value`, t.at)
        }
        return { type: 'call', name: t.name, args }
      }
    }
    throw missingOperand()
  }

  // Say what the operand should follow, or failing that, precede.
  function missingOperand() {
    const prev = tokens[pos - 1]
    if (prev?.type === '(') return new ExprError('a number or x inside the brackets', here())
    if (prev) return new ExprError(`a number or x after ${prev.text}`, here())
    return new ExprError(`a number or x before ${peek().text}`, here())
  }

  const tree = sum()
  if (pos < tokens.length) {
    if (peek().type === ')') throw new ExprError('no bracket to close here', here())
    if (peek().type === ',') throw new ExprError('a comma only goes inside root(n, x)', here())
    throw missingOperand()
  }
  return tree
}

const BINARY = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '^': (a, b) => Math.pow(a, b),
}

// Lanczos approximation (g = 7), reflected below 0.5.
const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
  1.5056327351493116e-7,
]
function gamma(z) {
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z))
  z -= 1
  let a = LANCZOS[0]
  const t = z + 7.5
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (z + i)
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * a
}

// n! exactly for whole numbers, gamma(n + 1) between them; undefined at negative integers.
function factorial(n) {
  if (Number.isInteger(n)) {
    if (n < 0) return NaN
    if (n > 170) return Infinity
    let p = 1
    for (let i = 2; i <= n; i++) p *= i
    return p
  }
  return gamma(n + 1)
}

// Real nth root: odd roots of negatives stay real.
function root(n, v) {
  if (v < 0 && Number.isInteger(n) && n % 2 !== 0) return -Math.pow(-v, 1 / n)
  return Math.pow(v, 1 / n)
}

const TRIG = new Set(['sin', 'cos', 'tan'])
const INVERSE_TRIG = new Set(['asin', 'acos', 'atan'])
const DEG = Math.PI / 180

function build(node, deg) {
  switch (node.type) {
    case 'num': {
      const v = node.value
      return () => v
    }
    case 'x':
      return (x) => x
    case 'neg': {
      const a = build(node.arg, deg)
      return (x) => -a(x)
    }
    case 'fact': {
      const a = build(node.arg, deg)
      return (x) => factorial(a(x))
    }
    case 'bin': {
      const f = BINARY[node.op]
      const l = build(node.left, deg)
      const r = build(node.right, deg)
      return (x) => f(l(x), r(x))
    }
    case 'call': {
      const args = node.args.map((arg) => build(arg, deg))
      if (node.name === 'root') {
        const [n, v] = args
        return (x) => root(n(x), v(x))
      }
      const f = FUNCTIONS[node.name]
      const [a] = args
      if (deg && TRIG.has(node.name)) return (x) => f(a(x) * DEG)
      if (deg && INVERSE_TRIG.has(node.name)) return (x) => f(a(x)) / DEG
      return (x) => f(a(x))
    }
  }
}

export function compile(source, { angle = 'rad' } = {}) {
  try {
    return { ok: true, fn: build(parseTokens(tokenize(source), source.length), angle === 'deg') }
  } catch (e) {
    if (e instanceof ExprError) return { ok: false, error: { message: e.message, at: e.at } }
    throw e
  }
}

export function evaluate(source, x, opts) {
  const compiled = compile(source, opts)
  return compiled.ok ? { ok: true, value: compiled.fn(x) } : compiled
}
