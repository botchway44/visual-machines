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
  // Not to the last digit: one kind of computer rounds its sums a little differently from another.
  assert.deepStrictEqual(model.clue.map((row) => row.length), meals.clue.map((row) => row.length))
  const kept = meals.clue.flat()
  model.clue.flat().forEach((v, i) => assert.ok(Math.abs(v - kept[i]) < 1e-9, `number ${i}: ${v} is not ${kept[i]}`))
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

test('dishes typed as plain text are read by their names', () => {
  const { readNames, followNames } = require('../.test-build/vocab.js')
  const dishes = [{ ch: 'a', name: 'pizza' }, { ch: 'b', name: 'ice cream' }, { ch: 'c', name: 'sushi' }]
  const read = readNames(dishes, 'Pizza, ice   cream zebra su')
  assert.strictEqual(read.letters, 'ab')
  assert.deepStrictEqual(read.unknown, ['zebra'])
  assert.strictEqual(read.partial.rest, 'shi')
  // a name of two words is not finished, or unknown, after its first
  assert.strictEqual(readNames(dishes, 'ice ').partial.rest, 'cream')
  // what was typed stays when the letters only go on, and a name begun gives way to the one added
  assert.strictEqual(followNames(dishes, 'pizza su', 'ab'), 'pizza, ice cream')
  assert.strictEqual(followNames(dishes, 'pizza zebra', 'ac'), 'pizza zebra, sushi')
  assert.strictEqual(followNames(dishes, 'pizza', 'c'), 'sushi')
  assert.strictEqual(followNames(dishes, '', 'abc'), 'pizza, ice cream, sushi')
})

test('no machine opens with an empty box, or with nothing in it that it reads', async () => {
  const { reads, startOf } = require('../.test-build/vocab.js')
  const { readClue } = require('../.test-build/tokens.js')
  const { cards, tokens } = await library
  for (const m of cards) assert.ok(reads(m, startOf(m)), m.id)
  for (const m of tokens) assert.ok(readClue(m, m.start).typed, m.id)
  // a reader's machine with none of the usual letters starts on its own
  assert.strictEqual(startOf({ alphabet: ' abc', context: 2 }), 'ab')
  assert.strictEqual(startOf({ alphabet: ' abc', context: 2, start: '' }), 'ab')
})

test('a name typed in full turns into its picture, and the cursor keeps its place', () => {
  const { readNames, followNames, signNames, signOf } = require('../.test-build/vocab.js')
  assert.strictEqual(signOf('1f355'), '🍕')
  assert.strictEqual(signOf('a-slice'), undefined)
  const dishes = [{ ch: 'a', name: 'tea', sign: '🍵' }, { ch: 'b', name: 'tea cake', sign: '🍰' }, { ch: 'c', name: 'pizza', sign: '🍕' }]
  assert.deepStrictEqual(signNames(dishes, 'pizza', 5), { text: '🍕', caret: 2 })
  // the cursor stays after what was just typed, in the middle of the text too
  assert.deepStrictEqual(signNames(dishes, '🍕 pizza 🍵', 8), { text: '🍕 🍕 🍵', caret: 5 })
  // "tea" waits while "tea cake" may still be meant
  assert.strictEqual(signNames(dishes, 'tea ', 4).text, 'tea ')
  assert.strictEqual(signNames(dishes, 'tea, ', 5).text, '🍵, ')
  assert.strictEqual(signNames(dishes, 'tea cake', 8).text, '🍰')
  // pictures are read with nothing between them
  assert.strictEqual(readNames(dishes, '🍕🍵x').letters, 'ca')
  assert.strictEqual(followNames(dishes, '🍕 pi', 'cb'), '🍕 🍰')
})
