// Training the attention and transformer machines: the blame against measured blame, against the course's
// Python, and the guesses against the recipe that the page reads with.
const test = require('node:test')
const assert = require('node:assert')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { gunzipSync } = require('node:zlib')
const { loadLibrary } = require('../.test-build/library.js')
const { forwardTokens, practiceOf, validateTokens } = require('../.test-build/tokens.js')
const { blameOf, freshTokens, seeded, trainer } = require('../.test-build/train-tokens.js')

const library = loadLibrary(async (file) => JSON.parse(readFileSync(join(__dirname, '../public/lessons', file), 'utf8')))
const machines = async () => (await library).tokens

/** every table of a machine as rows that can be changed in place, in the order of the course's Python */
function tables(m) {
  const both = (n) => [[n.scale], [n.shift]]
  return [
    m.cards, ...(m.places ? [m.places] : []), m.answers,
    ...m.blocks.flatMap((b) => [b.ask, b.label, b.content, ...(b.think ?? []), ...(b.norms ?? []).flatMap(both)]),
    ...(m.lastNorm ? both(m.lastNorm) : []),
  ]
}

const close = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by * Math.max(1, Math.abs(a), Math.abs(b)), `${what}: ${a} and ${b}`)

/** measured: move one number a little both ways, and see how much the loss moves */
function measured(model, examples, many) {
  const { blame } = blameOf(model, examples)
  const copy = structuredClone(model)
  const copies = tables(copy)
  const random = seeded(3)
  tables(blame).forEach((table, t) => {
    const size = table.length * table[0].length
    const places = size <= many ? [...Array(size).keys()] : Array.from({ length: many }, () => Math.floor(random() * size))
    for (const at of places) {
      const [r, c] = [Math.floor(at / table[0].length), at % table[0].length]
      const old = copies[t][r][c]
      const tiny = 1e-5
      copies[t][r][c] = old + tiny
      const up = blameOf(copy, examples).loss
      copies[t][r][c] = old - tiny
      const down = blameOf(copy, examples).loss
      copies[t][r][c] = old
      close((up - down) / (2 * tiny), table[r][c], 1e-6, `${model.id}, table ${t}, row ${r}, number ${c}`)
    }
  })
}

const few = (model) => {
  const practice = practiceOf(model)
  return [0, 1].map((i) => practice.get(i % practice.count))
}

test('every lesson machine has practice that fits it', async () => {
  for (const m of await machines()) {
    assert.ok(m.training, m.id)
    assert.strictEqual(validateTokens(m), null, m.id)
  }
})

test('the blame of every machine matches the measured blame, with random and with trained weights', async () => {
  for (const m of await machines()) {
    measured(freshTokens(m, 5), few(m), 12)
    measured(m, few(m), 6)
  }
})

test('every number of the small machines, and the other shapes a file may have', async () => {
  const all = await machines()
  const small = (id) => all.find((m) => m.id === id)
  for (const id of ['attention-by-hand', 'attention-who-chased']) measured(freshTokens(small(id), 2), few(small(id)), Infinity)
  const big = small('transformer-write')
  const shapes = [
    { mask: false, divide: false },
    { places: null, lastNorm: null },
    { everyAsks: false },
    { blocks: big.blocks.map((b) => ({ ...b, add: false })) },
    { blocks: big.blocks.map((b) => ({ ...b, norms: null })) },
    { blocks: big.blocks.map((b) => ({ ...b, think: null })) },
  ]
  for (const shape of shapes) {
    const m = freshTokens({ ...big, ...shape }, 4)
    measured(m, few(m), 6)
  }
})

test('the loss and the right guesses are those of the recipe the page reads with', async () => {
  for (const m of await machines()) {
    const examples = few(m)
    let loss = 0, right = 0, total = 0
    for (const { ids, targets } of examples)
      targets.forEach((y, i) => {
        if (y < 0) return
        // a masked machine sees no later token, so reading up to here gives the same numbers
        const f = forwardTokens(m, m.mask ? ids.slice(0, i + 1) : ids)
        const top = Math.max(...f.scores)
        loss += Math.log(f.scores.reduce((a, s) => a + Math.exp(s - top), 0)) + top - f.scores[y]
        right += f.guess === y ? 1 : 0
        total++
      })
    const got = blameOf(m, examples)
    close(got.loss, loss / total, 1e-9, m.id)
    assert.deepStrictEqual([got.right, got.total], [right, total], m.id)
  }
})

test("blame and three Adam steps are the course's Python, number by number", async () => {
  const saved = JSON.parse(gunzipSync(readFileSync(join(__dirname, 'fixtures/training.json.gz'))).toString())
  for (const python of saved) {
    const lesson = (await machines()).find((m) => m.id === python.id)
    // the same pieces, and no others, in every round
    const lines = python.examples.map((e) => e.ids.concat(e.targets.at(-1)).map((id) => lesson.tokens[id]).join(lesson.unit === 'word' ? ' ' : ''))
    const model = { ...lesson, training: { ...lesson.training, text: undefined, lines, step: python.step, batch: 32 } }
    assert.deepStrictEqual(practiceOf(model).get(0), python.examples[0])
    const same = (rows, got, what) => rows.forEach((table, t) => table.forEach((row, r) => row.forEach((v, c) => close(got[t][r][c], v, 1e-8, `${python.id} ${what} ${t} ${r} ${c}`))))
    const first = blameOf(model, python.examples)
    close(first.loss, python.loss, 1e-9, 'loss')
    same(python.blame, tables(first.blame), 'blame')
    const training = trainer(model)
    for (let i = 0; i < 3; i++) training.round()
    same(python.after, tables(training.now()), 'weight')
  }
})

test('a plain round is new = old − step × blame, and the machine it started from is left alone', async () => {
  const m = (await machines()).find((x) => x.id === 'attention-who-chased')
  const kept = structuredClone(m)
  const training = trainer(m)
  training.round()
  const { before, blame, move } = training.last()
  const now = tables(training.now())
  tables(before).forEach((table, t) => table.forEach((row, r) => row.forEach((old, c) => {
    close(now[t][r][c], old - m.training.step * tables(blame)[t][r][c], 1e-12, 'new')
    close(tables(move)[t][r][c], old - now[t][r][c], 1e-12, 'move')
  })))
  assert.deepStrictEqual(m, kept)
})

test('from random weights every machine learns', { timeout: 60000 }, async () => {
  for (const m of await machines()) {
    const training = trainer(freshTokens(m, m.training.seed))
    const rounds = Array.from({ length: m.id === 'attention-by-hand' ? m.training.rounds : 60 }, () => training.round())
    const average = (list) => list.reduce((a, r) => a + r.loss, 0) / list.length
    assert.ok(average(rounds.slice(-5)) < 0.7 * average(rounds.slice(0, 3)), `${m.id}: ${rounds[0].loss} to ${rounds.at(-1).loss}`)
  }
})

test('the same start gives the same rounds', async () => {
  const m = (await machines()).find((x) => x.id === 'transformer-write')
  const run = () => {
    const training = trainer(freshTokens(m, 1))
    return [training.round(), training.round(), training.round()]
  }
  assert.deepStrictEqual(run(), run())
})

test('practice that does not fit says so', async () => {
  const m = (await machines()).find((x) => x.id === 'attention-who-chased')
  const bad = (training) => validateTokens({ ...m, training: { ...m.training, ...training } })
  assert.match(bad({ lines: ['the cow chased'] }), /no card/)
  assert.match(bad({ lines: [] }), /"text" or "lines"/)
  assert.match(bad({ lines: ['the'] }), /nothing to guess/)
  assert.match(bad({ lines: ['the cat chased the dog . behind was the cat .'] }), /too long/)
  assert.match(bad({ note: 5 }), /note/)
  assert.match(bad({ step: 0 }), /step/)
  assert.match(bad({ method: 'fast' }), /method/)
  assert.match(bad({ batch: 0 }), /batch/)
  assert.strictEqual(validateTokens({ ...m, training: undefined }), null)
  assert.throws(() => trainer({ ...m, training: undefined }), /cannot be trained/)
})
