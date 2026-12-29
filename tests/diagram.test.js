// The picture of a machine is read off the machine, so it has the same parts and numbers as the sums.
const test = require('node:test')
const assert = require('node:assert')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { diagram } = require('../.test-build/diagram.js')
const { loadLibrary } = require('../.test-build/library.js')
const { cardMachine } = require('../.test-build/recipe.js')
const { lessonMachine } = require('../.test-build/tokens.js')

const library = () => loadLibrary(async (file) => JSON.parse(readFileSync(join(__dirname, '../public/lessons', file), 'utf8')))
const boxes = (pieces) => pieces.flatMap((p) => (p.type === 'box' ? [p.box] : p.type === 'row' ? p.boxes : p.type === 'skip' ? [...boxes(p.inside), p.add] : boxes(p.inside)))
const stored = (machine) => Array.from(machine.tensors.values()).reduce((n, t) => n + t.data.length, 0)

test('every lesson machine has a picture with all its learned numbers and no unfilled words', async () => {
  const { cards, tokens } = await library()
  for (const model of [...cards, ...tokens]) {
    const picture = diagram(model)
    const total = stored('kind' in model ? lessonMachine(model) : cardMachine(model))
    assert.ok(picture.total.includes(` ${total.toLocaleString('en-US')}.`), `${model.id}: ${picture.total}, stored ${total}`)
    for (const b of boxes(picture.pieces)) assert.ok(b.title && !/[{}]/.test(`${b.title} ${b.note}`), `${model.id}: ${b.title} ${b.note}`)
  }
})

test('only the parts a machine has are drawn', async () => {
  const { tokens } = await library()
  for (const model of tokens) {
    const titles = boxes(diagram(model).pieces).map((b) => b.title)
    const has = (start) => titles.some((t) => t.startsWith(start))
    assert.strictEqual(has('Think'), model.blocks.some((b) => b.think), model.id)
    assert.strictEqual(has('Add it to the list'), model.blocks.some((b) => b.add), model.id)
    assert.strictEqual(has('Normalise'), model.blocks.some((b) => b.norms) || !!model.lastNorm, model.id)
    assert.strictEqual(has('Add its place card'), !!model.places, model.id)
  }
})

test('the look box says who asks and what may be seen, as the sums do it', async () => {
  const { tokens } = await library()
  for (const model of tokens) {
    const look = boxes(diagram(model).pieces).find((b) => b.title.startsWith('Look')).note
    assert.strictEqual(look.includes('Only the last'), !model.everyAsks, model.id)
    assert.strictEqual(look.includes('never at a later one'), model.everyAsks && model.mask, model.id)
    assert.strictEqual(look.includes(`square root of ${model.cards[0].length / model.heads}:`), model.divide, model.id)
    assert.strictEqual(look.includes(`${model.heads} heads`), model.heads > 1, model.id)
  }
})
