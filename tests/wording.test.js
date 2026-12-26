// A machine's own words win; anything wrong with them leaves the default.
const test = require('node:test')
const assert = require('node:assert')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { wording } = require('../.test-build/wording.js')
const { engine } = require('../.test-build/engine.js')
const { loadLibrary } = require('../.test-build/library.js')

const defaults = { a: 'Read {letters}.' }
const say = (own) => wording(defaults, own, { letters: 'the' })('a')

test('own words are used, with their placeholders filled', () => {
  assert.strictEqual(say({ a: '{letters}! <b>{letters}</b>' }), 'the! <b>the</b>')
})

test('missing, wrong or unknown words fall back to the default', () => {
  for (const own of [undefined, null, 'x', 5, {}, { a: 5 }, { a: '  ' }, { a: 'Read {nothing}.' }, { a: '{constructor}' }, { b: 'other' }])
    assert.strictEqual(say(own), 'Read the.', JSON.stringify(own))
})

test('a lesson file and its machines can write their own', async () => {
  const read = async (file) => JSON.parse(readFileSync(join(__dirname, '../public/lessons', file), 'utf8'))
  const library = await loadLibrary(async (file) => {
    const json = await read(file)
    if (!json.machines) return json
    const wording = { 'calc.ids.title': 'from the lesson', 'calc.cards.title': 'from the lesson' }
    return { ...json, wording, machines: json.machines.map((m) => ({ ...m, wording: { 'calc.cards.title': 'from the machine' } })) }
  })
  const steps = engine.trace(library.start, 'the ')
  assert.deepStrictEqual(steps.slice(0, 2).map((s) => s.title), ['from the lesson', 'from the machine'])
})
