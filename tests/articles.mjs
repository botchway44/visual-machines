// Proves the lab's TypeScript maths matches the article's Python.
//   pnpm check:articles
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(join(root, 'package.json'))
const katex = require('katex')

// Turn lib/*.ts into JavaScript, the same way the tests do.
const out = join(root, '.test-build')
execFileSync('pnpm', ['exec', 'tsc', '-p', 'tsconfig.test.json'], { cwd: root, stdio: 'inherit' })
const load = createRequire(join(out, 'x.js'))
const { engine, evaluate, traceQuestions, count } = load('./engine.js')
const { loadLibrary } = load('./library.js')
const { forwardTokens, traceTokens, readClue, validateTokens } = load('./tokens.js')
const preset = (id) => presets.find((p) => p.id === id)

// The numbers the articles' Python printed, saved once (tests/fixtures/python.json.gz).
const python = JSON.parse(gunzipSync(readFileSync(join(root, 'tests/fixtures/python.json.gz'))).toString())
const library = await loadLibrary(async (file) => JSON.parse(readFileSync(join(root, 'public/lessons', file), 'utf8')))
const presets = library.cards
const made = Object.fromEntries(library.tokens.map((m) => [m.id, m]))

let failed = 0
const check = (ok, what) => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`)
}
const gap = (a, b) => {
  if (a === null || b === null) return a === b ? 0 : Infinity
  if (typeof a === 'number') return Math.abs(a - b)
  if (a.length !== b.length) return Infinity
  return a.reduce((worst, x, i) => Math.max(worst, gap(x, b[i])), 0)
}
const small = (x) => x.toExponential(1)

console.log('\n-- presets: valid, weights, shares, loss, right --')
for (const model of presets) {
  const ref = python.presets[model.id]
  check(engine.validate(model) === null, `${model.id}: valid ${engine.validate(model) ?? ''}`)
  if (!ref) continue // not from an article, so there are no Python numbers to agree with
  const w = Math.max(gap(model.clue, ref.clue), gap(model.answer, ref.answer))
  check(w <= 5.001e-7, `${model.id}: stored weights = Python (worst gap ${small(w)})`)
  let shares = 0
  let full = 0
  for (const clue of Object.keys(ref.shares)) {
    const got = engine.forward(model, clue).shares
    shares = Math.max(shares, gap(got, ref.shares[clue]))
    full = Math.max(full, gap(got, ref.fullShares[clue]))
  }
  check(shares <= 1e-12 && full <= 1e-4,
    `${model.id}: shares for ${Object.keys(ref.shares).length} clues (same weights ${small(shares)}, full-precision Python ${small(full)})`)
  const m = evaluate(model)
  check(Math.abs(m.loss - ref.measure.loss) <= 1e-12 && m.right === ref.measure.right && m.total === ref.measure.total,
    `${model.id}: loss ${m.loss.toFixed(4)}, right ${m.right}/${m.total} = ${(100 * m.right / m.total).toFixed(1)} of 100`)
  if (model.text) check(model.text === python.text, `${model.id}: text = data.txt`)
}

console.log('\n-- the article scripts\' own loss and right (400 rounds) --')
for (const [id, says] of Object.entries(python.scripts)) {
  const m = evaluate(preset(id))
  check(Math.abs(m.loss - says.loss) <= 1e-4 && Math.abs(100 * m.right / m.total - says.right) < 1e-9,
    `${id}: script says loss ${says.loss.toFixed(4)}, right ${says.right.toFixed(2)}%`)
}

console.log('\n-- training rounds against Python --')
for (const [id, snapshots] of Object.entries(python.training)) {
  const [start, ...later] = snapshots
  let model = { ...preset(id), clue: start.clue, answer: start.answer }
  const before = JSON.stringify(model)
  const original = model
  let done = 0
  for (const [k, rounds] of [1, 2, 5].entries()) {
    while (done < rounds) {
      model = engine.trainRound(model).model
      done++
    }
    const want = later[k]
    const w = Math.max(gap(model.clue, want.clue), gap(model.answer, want.answer))
    const m = evaluate(model)
    check(w <= 1e-6 && Math.abs(m.loss - want.loss) <= 1e-6,
      `${id}, ${rounds} round(s) from the random start: weights gap ${small(w)}, loss ${m.loss.toFixed(6)}`)
  }
  check(JSON.stringify(original) === before, `${id}: trainRound did not change its input`)
}
for (const [id, rounds] of Object.entries(python.worksheets)) {
  let model = preset(id)
  rounds.forEach((want, r) => {
    const got = engine.trainRound(model)
    model = got.model
    const w = Math.max(gap(model.clue, want.tables[0]), gap(model.answer, want.tables[1] ?? null))
    check(w <= 2e-6 && Math.abs(got.loss - want.loss) <= 1e-6,
      `${id}, round ${r + 1}: loss before ${got.loss.toFixed(6)}, weights gap ${small(w)}`)
  })
}
for (const [from, to] of [['final-8-start', 'final-8'], ['two-cards-2-start', 'two-cards-2']]) {
  let model = preset(from)
  const t = performance.now()
  for (let r = 0; r < 400; r++) model = engine.trainRound(model).model
  const ms = performance.now() - t
  const got = evaluate(model)
  const want = evaluate(preset(to))
  check(got.right === want.right && Math.abs(got.loss - want.loss) <= 1e-3,
    `400 rounds in TypeScript from ${from}: loss ${got.loss.toFixed(4)}, right ${got.right} (${(ms / 400).toFixed(1)} ms a round)`)
}

console.log('\n-- the planned figures --')
{
  const two = preset('worksheet-two-cards')
  const one = preset('worksheet-one-card')
  const share = (m, clue, ch) => engine.forward(m, clue).shares[m.alphabet.indexOf(ch)]
  const a = engine.forward(two, 'the ')
  const next = engine.trainRound(two).model
  const figures = [
    ['two cards pool 1', a.pool[0], 0.272], ['two cards pool 2', a.pool[1], -0.494],
    ['two cards share of c, %', 100 * share(two, 'the ', 'c'), 12.7, 1],
    ['two cards loss the␣→c', -Math.log(share(two, 'the ', 'c')), 2.061],
    ['two cards loss he␣d→t', -Math.log(share(two, 'he d', 't')), 1.421],
    ['t clue card 1 after round 1', next.clue[0][0], -0.547], ['t clue card 2 after round 1', next.clue[0][1], -0.484],
    ['c answer card 1 after round 1', next.answer[4][0], -0.508], ['c answer card 2 after round 1', next.answer[4][1], 0.184],
    ['one card loss the␣→c', -Math.log(share(one, 'the ', 'c')), 1.72], ['one card loss he␣d→t', -Math.log(share(one, 'he d', 't')), 2.015],
    ['joined 8 trained the␣: c, %', 100 * share(preset('final-8'), 'the ', 'c'), 29.3, 1],
    ['joined 8 trained the␣: d, %', 100 * share(preset('final-8'), 'the ', 'd'), 23.8, 1],
  ]
  for (const [what, got, want, digits = 3] of figures)
    check(got.toFixed(digits) === want.toFixed(digits), `${what}: ${got.toFixed(digits + 1)} (planned ${want})`)
}

console.log('\n-- the trace --')
const lintSteps = (steps, label, ms) => {
  const ids = new Set()
  let total = 0
  const bad = []
  const walk = (s) => {
    total++
    if (ids.has(s.id)) bad.push(`twice: ${s.id}`)
    ids.add(s.id)
    for (const key of ['formula', 'numbers'])
      if (s[key] !== undefined) {
        try {
          if (/NaN|undefined/.test(s[key])) throw new Error('NaN or undefined')
          katex.renderToString(s[key], { throwOnError: true, strict: 'error', displayMode: true })
        } catch (e) {
          bad.push(`${s.id}: ${e.message}`)
        }
      }
    for (const v of s.result ?? []) if (!Number.isFinite(v.value)) bad.push(`${s.id}: value ${v.value}`)
    ;(s.children ?? []).forEach(walk)
  }
  steps.forEach(walk)
  check(bad.length === 0, `${label}: ${total} steps, ids all different, built in ${ms.toFixed(0)} ms ${bad.slice(0, 3).join(' | ')}`)
  return ids
}
const timed = (make) => {
  const t = performance.now()
  const steps = make()
  return [steps, performance.now() - t]
}
const wide = (c) => [...c, ...c, ...c, ...c]
const big = { ...preset('final-8'), id: 'big', clue: preset('final-8').clue.map(wide), answer: preset('final-8').answer.map(wide) }
const hot = { ...preset('final-2'), id: 'very-big-scores', answer: preset('final-2').answer.map((c) => c.map((x) => x * 500)) }
for (const model of [...presets, big, hot]) {
  const typed = model.start ?? 'the ' // a machine whose cards are not letters has its own beginning
  const answer = model.alphabet.includes('c') ? 'c' : model.alphabet[0] // not every machine has a card for c
  const [steps, ms] = timed(() => engine.trace(model, typed, answer))
  lintSteps(steps, model.id, ms)

  // The trace's own update must be one training round on this one question.
  const one = engine.trainRound({ ...model, text: undefined, questions: [{ clue: typed.padStart(model.context).slice(-model.context), answer }] }).model
  let worst = 0
  for (const group of steps.find((s) => s.id === 'update').children.filter((c) => c.children)) {
    const table = group.id === 'update/answer' ? one.answer : one.clue
    for (const card of group.children) worst = Math.max(worst, gap(card.result.map((v) => v.value), table[card.letter]))
  }
  check(worst <= 1e-9, `${model.id}: update in the trace = training on that question (gap ${small(worst)})`)
}
for (const id of ['worksheet-one-card', 'worksheet-two-cards']) {
  const [steps, ms] = timed(() => traceQuestions(preset(id)))
  lintSteps(steps, `${id}, both questions`, ms)
  const next = engine.trainRound(preset(id)).model
  let worst = 0
  for (const group of steps.find((s) => s.id === 'update').children.filter((c) => c.children)) {
    const table = group.id === 'update/answer' ? next.answer : next.clue
    for (const card of group.children) worst = Math.max(worst, gap(card.result.map((v) => v.value), table[card.letter]))
  }
  check(worst <= 1e-12, `${id}: traced update = trainRound (gap ${small(worst)})`)
}
{
  const join = preset('final-8')
  check(gap(engine.forward(join, 'he').shares, engine.forward(join, '  he').shares) === 0, 'join: a short clue is padded with spaces')
  check(gap(engine.forward(join, 'on the ').shares, engine.forward(join, 'the ').shares) === 0, 'only the last 4 letters are used')
  const avg = preset('one-card-2')
  check(gap(engine.forward(avg, 't').pool, avg.clue[1]) === 0, 'average: one letter gives its own card as the pool')
  lintSteps(engine.trace(join, 't', 'h'), 'join, one typed letter', 0)
  lintSteps(engine.trace(avg, 't', 'h'), 'average, one typed letter', 0)
  lintSteps(engine.trace(join, 'the '), 'no answer', 0)
  const top = (ids) => [...ids].filter((i) => !i.startsWith('update/clue') && !/^(way2|ids|cards|score\/|poolblame\/\d+\/)/.test(i)).sort().join()
  const a = lintSteps(engine.trace(join, 'the ', 'c'), 'ids for the␣', 0)
  const b = lintSteps(engine.trace(join, 'mat.', ' '), 'ids for mat.', 0)
  check(top(a) === top(b) && a.size === b.size, 'step ids do not depend on the typed letters')
  console.log('     count the␣:', count(join, 'the ').counts.map((c) => `${c.letter}=${c.count}`).join(' '))
}

console.log('\n-- validate rejects broken models --')
const good = preset('final-8')
for (const [what, broken] of [
  ['not an object', 5],
  ['duplicate letter', { ...good, alphabet: good.alphabet.slice(0, -1) + 't' }],
  ['missing card', { ...good, clue: good.clue.slice(1) }],
  ['wrong answer width', { ...good, answer: good.clue }],
  ['one card with join', { ...good, answer: null }],
  ['not finite', { ...good, clue: good.clue.map((c) => c.map(() => Infinity)) }],
  ['too large', { ...good, clue: good.clue.map(() => Array(1000).fill(0)) }],
  ['unknown letter in text', { ...good, text: 'the zebra' }],
  ['unknown letter in questions', { ...good, questions: [{ clue: 'zzzz', answer: 'c' }] }],
  ['step is text', { ...good, step: 'x' }],
]) check(typeof engine.validate(broken) === 'string', `${what}: ${engine.validate(broken)}`)

console.log('\n-- attention and transformer machines --')
const flat = (x) => (typeof x === 'number' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(flat) : [])
for (const [id, want] of Object.entries(python.attention.machines)) {
  const model = made[id]
  check(validateTokens(model) === null, `${id}: valid ${validateTokens(model) ?? ''}`)
  const { training, ...weights } = model // what it practises on is not a weight
  const w = gap(flat(weights), flat(want))
  check(w <= 1e-6, `${id}: stored weights = a new run of the script (${flat(weights).length} numbers, worst gap ${small(w)})`)
  for (const [text, ref] of Object.entries(python.attention.refs[id])) {
    const f = forwardTokens(model, readClue(model, text).ids)
    const looks = model.blocks.map((_, b) => f.blocks[b].looks.map((head) => head[head.length - 1]))
    const d = Math.max(gap(looks, ref.looks), gap(f.final, ref.final), gap(f.shares, ref.shares))
    const loose = id === 'attention-by-hand' ? 1e-5 : 1e-9 // the by-hand refs use the unrounded cards
    check(d <= loose, `${id}: '${text}': looks, final list and shares = Python (worst gap ${small(d)})`)
    const [steps, ms] = timed(() => traceTokens(model, f.ids, 0))
    lintSteps(steps, `${id}: '${text}' trace`, ms)
    check(gap(steps.find((s) => s.id === 'shares').result.map((v) => v.value), f.shares) === 0, `${id}: traced shares = forward`)
    for (let n = 1; model.mask && n < f.ids.length; n++) {
      const part = forwardTokens(model, f.ids.slice(0, n))
      const later = Math.max(...part.blocks.map((b, i) => gap(b.out[n - 1], f.blocks[i].out[n - 1])))
      if (later > 1e-12) check(false, `${id}: a later token changed place ${n}`)
    }
  }
}
{
  const hand = made['attention-by-hand']
  const f = forwardTokens(hand, readClue(hand, 'the ').ids)
  const c = f.shares[hand.tokens.indexOf('c')]
  check((100 * c).toFixed(2) === '4.41' && (-Math.log(c)).toFixed(3) === '3.121', `by hand, the article: share of c ${(100 * c).toFixed(2)}%, loss ${(-Math.log(c)).toFixed(3)}`)
  const who = made['attention-who-chased']
  const got = forwardTokens(who, readClue(who, who.start).ids)
  check(who.tokens[got.guess] === 'hen' && got.blocks[0].looks[0][8][1] > 0.999, 'who chased: guesses hen and looks at place 2, as the article says')
  for (const id of Object.keys(made)) {
    const m = made[id]
    const g = forwardTokens(m, readClue(m, m.start).ids)
    console.log(`     ${id}: ${JSON.stringify(m.start)} -> ${JSON.stringify(m.tokens[g.guess])} ${(100 * g.shares[g.guess]).toFixed(1)}%`)
  }
  for (const [what, broken] of [['rows missing', { ...who, cards: who.cards.slice(1) }], ['heads', { ...who, heads: 3 }], ['bad unit', { ...who, unit: 'x' }], ['no blocks', { ...who, blocks: [] }]])
    check(typeof validateTokens(broken) === 'string', `${what}: ${validateTokens(broken)}`)
}

rmSync(out, { recursive: true, force: true })
console.log(failed ? `\n${failed} checks FAILED` : '\nall checks passed')
process.exit(failed ? 1 : 0)
