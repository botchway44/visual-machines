// A machine whose Python is shown: the numbers on screen are the ones that Python gives.
const test = require('node:test')
const assert = require('node:assert')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { engine } = require('../.test-build/engine.js')
const { loadLibrary } = require('../.test-build/library.js')
const { freshCards } = require('../.test-build/train-show.js')
const { walkCode, trainCode } = require('../.test-build/code.js')

const library = loadLibrary(async (file) => JSON.parse(readFileSync(join(__dirname, '../public/lessons', file), 'utf8')))

test('the cards of the meals machine are the library’s first cards, trained', async () => {
  const meals = (await library).cards.find((m) => m.id === 'meals')
  let model = freshCards(meals, meals.training.seed)
  for (let i = 0; i < meals.training.rounds; i++) model = engine.trainRound(model).model
  assert.deepStrictEqual(model.clue, meals.clue)
  assert.strictEqual(meals.things.length, meals.alphabet.length)
})

test('Python is shown only for a machine that says how to make it', async () => {
  const { cards } = await library
  const meals = cards.find((m) => m.id === 'meals')
  assert.match(walkCode(meals, 'pool', meals.start), /clue = "pizza burger taco curry"/)
  assert.match(trainCode(meals, 'loss', 2, 5), /train_on\(questions, rounds=5\)\nasked, came = questions\[2\]/)
  const plain = { ...meals, python: undefined }
  assert.strictEqual(walkCode(plain, 'pool', meals.start), undefined)
  assert.strictEqual(trainCode(plain, 'loss', 0, 0), undefined)
})

test('every machine with Python gets it, written from its own file', async () => {
  for (const m of (await library).cards.filter((m) => m.python)) {
    const code = walkCode(m, 'pool', m.start ?? 'the ')
    assert.match(code, /from machine import/, m.id)
    if (m.python.fresh) assert.match(code, new RegExp(`seed=${m.training.seed}`), m.id)
  }
})
