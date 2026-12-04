// Rewrites `adl-known-failures.json` beside this file: the test suite cases
// the player does not pass yet, each with its matrix row, why, and every
// failure, which `scorm2004-conformance.spec.ts` pins. Record a run in both
// engines, then classify any new failing case in ROW below:
//
//   ADL_RECORD=/tmp/adl.jsonl npx playwright test scorm2004-conformance -g "ADL LMS"
//   node tests/desktop-ui/scorm2004-conformance/known-failures.mjs /tmp/adl.jsonl
//
// A case must fail the same way in every engine and run.
import fs from 'node:fs'

const recFile = process.argv[2]
const outFile = new URL('./adl-known-failures.json', import.meta.url)
if (!recFile) throw new Error('usage: known-failures.mjs <recorded run>')
const WHY = {
  choice: 'The choices offered differ from the suite\'s: the runtime\'s choice validity (stopForwardTraversal on the current activity not stopping a forward choice, choiceExit and forwardOnly edge cases, a choice of the root it accepts where the suite expects none, adl.nav.request_valid answering true for requests the engine then refuses).',
  delivery: 'The sequencing engine delivers a different activity from the one the suite\'s pseudo-code run expects; all but T-01b and SX-04b are differences the runtime documents as deliberate (completion of an activity with no content, an empty child set in all and none rollup, ifNotSkipped, a named objective\'s progress, post-condition rules after exit parent). In SX-04b the runtime applies skip rules when a choice of a cluster flows into it, where the standard\'s choice flow evaluates none.',
  end: 'An exit rule or exit-parent rule ends the attempt on the root, but the engine does not end the sequencing session; the player offers a choice instead.',
  validation: 'The runtime accepts values the standard refuses (timestamps with a zone after minutes, more than two fraction digits or years past 2038; durations without T; identifiers such as "urn:"; unknown language tags; malformed response patterns), answers 403 or 0 instead of 301 for a read past the end of a list, and 408 where the suite expects 351.',
  design: 'By design: the case reads objectives or data an earlier package of the suite wrote (adlseq:objectivesGlobalToSystem, adlcp:sharedDataGlobalToSystem); each package keeps its own objectives and data, so the second package starts without them.',
}
const ROW = {
  choice: ['CM-07a', 'CM-07b', 'CM-07c', 'CM-07e', 'CM-07f'],
  delivery: ['CM-06', 'CO-04c', 'CO-13a', 'RU-11', 'RU-13d', 'RU-15b', 'RU-19b', 'SX-04b', 'T-01b'],
  end: ['CO-07a', 'OB-08a', 'OB-08b', 'OB-09a'],
  validation: ['DMI'],
  design: ['CO-07b', 'DDM', 'OB-03c', 'OB-09b', 'SX-11c'],
}
const rowOf = {}
for (const [row, ids] of Object.entries(ROW)) for (const id of ids) rowOf[id] = row
const got = {}
for (const line of fs.readFileSync(recFile, 'utf8').split('\n').filter(Boolean)) {
  const r = JSON.parse(line)
  if (!r.failures.length) continue
  const text = JSON.stringify(r.failures)
  if (got[r.id] && got[r.id] !== text) throw new Error(`${r.id} differs between runs or engines`)
  got[r.id] = text
}
const out = {}
const missing = []
for (const id of Object.keys(got).sort()) {
  const row = rowOf[id]
  if (!row) { missing.push(id); continue }
  out[id] = { row, why: WHY[row], failures: JSON.parse(got[id]) }
}
for (const id of Object.keys(rowOf)) if (!got[id]) console.log('now passes:', id)
if (missing.length) throw new Error(`unclassified: ${missing.join(' ')}`)
// One case per line block, failures one per line, for readable diffs.
let text = '{\n'
const ids = Object.keys(out)
ids.forEach((id, index) => {
  const k = out[id]
  text += `  ${JSON.stringify(id)}: {\n    "row": ${JSON.stringify(k.row)},\n    "why": ${JSON.stringify(k.why)},\n    "failures": [\n`
  text += k.failures.map(f => `      ${JSON.stringify(f)}`).join(',\n')
  text += `\n    ]\n  }${index + 1 < ids.length ? ',' : ''}\n`
})
text += '}\n'
fs.writeFileSync(outFile, text)
console.log('wrote', ids.length, 'cases')
