// Every machine a reader can make is a working card machine, and it learns.
const test = require('node:test')
const assert = require('node:assert')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { loadLibrary } = require('../.test-build/library.js')
const { engine } = require('../.test-build/engine.js')
const { cardShow, freshCards } = require('../.test-build/train-show.js')
const { alphabetOf, firstWords, newMachine, practiceText, ROUNDS, sameKind, sizesOf, SIZES, TEXT, textProblem, WINDOWS } = require('../.test-build/new-machine.js')

const library = loadLibrary(async (file) => JSON.parse(readFileSync(join(__dirname, '../public/lessons', file), 'utf8')))

const count = (table) => table.reduce((s, row) => s + row.length, 0)

test('the sizes said are the sizes made, for every choice', async () => {
  for (const { text } of (await library).practice)
    for (const window of WINDOWS)
      for (const size of SIZES) {
        const m = newMachine({ window, size, text, rounds: 50 }, 1)
        const s = sizesOf({ window, size, text })
        assert.strictEqual(engine.validate(m), null)
        assert.deepStrictEqual([count(m.clue), count(m.answer), count(m.clue) + count(m.answer)], [s.clueTotal, s.answerTotal, s.total])
        assert.deepStrictEqual([m.clue[0].length, m.answer[0].length], [size, window * size])
        assert.strictEqual(engine.trainRound(m).total, s.questions)
      }
})

test('the usual choices give the lesson machine, with the same random start', async () => {
  const { start, practice } = await library
  assert.ok(sameKind(start))
  const { text, order } = practice.find((p) => p.text === start.text)
  const made = newMachine({ window: 4, size: 8, text, order, rounds: 400 }, 1)
  const lesson = freshCards(start, start.training.seed)
  assert.strictEqual(made.alphabet, lesson.alphabet)
  assert.deepStrictEqual([made.clue, made.answer, made.step], [lesson.clue, lesson.answer, lesson.step])
})

test('the smallest and the largest machines learn without the numbers running away', async () => {
  for (const { name, text } of (await library).practice)
    for (const [window, size] of [[1, 2], [1, 16], [4, 8], [8, 2], [8, 16]]) {
      let m = newMachine({ window, size, text, rounds: 50 }, 1)
      const losses = []
      for (let i = 0; i < 50; i++) {
        const r = engine.trainRound(m)
        losses.push(r.loss)
        m = r.model
      }
      assert.ok(losses.every(Number.isFinite) && losses.at(-1) < losses[0] * 0.95, `${name} ${window}×${size}: ${losses[0]} to ${losses.at(-1)}`)
    }
})

test('the given texts take the lesson machine’s step at every size, and the reader’s own takes smaller ones', async () => {
  const { start, practice } = await library
  const step = (window, text, own) => newMachine({ window, size: 2, text, own, rounds: 50 }, 1).step
  for (const { text } of practice) assert.deepStrictEqual(WINDOWS.map((w) => step(w, text)), WINDOWS.map(() => start.step))
  assert.deepStrictEqual(WINDOWS.map((w) => step(w, practice[0].text, true)), [1, 1, 1, 1, 0.5, 0.5, 0.5, 0.5])
})

test('very repetitive text does not make the numbers run away', () => {
  // each of these ran away with step 1.5: the first above 4 letters, the others at 4 letters too
  for (const typed of ['hmmmmmmmmmmmmmmm ok hmmmmmmmmmmmmmmmmmmmmm ok hmmmmmmmmm', `${'a'.repeat(29)}b ${'a'.repeat(28)}c`, `${'a'.repeat(200)}b c`, `${'ha'.repeat(40)}! ${'ho'.repeat(20)}`]) {
    const { text } = practiceText(typed)
    for (const window of WINDOWS)
      for (const size of [2, 8, 16]) {
        let m = newMachine({ window, size, text, own: true, rounds: 1000 }, 1)
        let loss = 0
        for (let i = 0; i < 400; i++) ({ model: m, loss } = engine.trainRound(m))
        assert.ok(loss < 1, `${text.slice(0, 20)} ${window}×${size}: ${loss}`)
      }
  }
})

test('with other sizes, the training walk-through shows the engine’s own numbers', async () => {
  const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a), Math.abs(b)), `${what}: ${a} and ${b}`)
  const { text } = (await library).practice.at(-1)
  for (const [window, size] of [[1, 12], [2, 4], [6, 2], [8, 16]]) {
    const before = engine.trainRound(newMachine({ window, size, text, rounds: 50 }, 1)).model
    const step = engine.trainRound(before)
    const show = cardShow(before, step.model)
    near(show.loss, step.loss, 'loss')
    const g = show.questions.length - 1
    for (const calc of [show.pool(g, window * size - 1), show.score(g, 1), show.share(g, 1), show.poolBlame(g, 0), show.questionLoss(g)]) near(calc.check, calc.result, calc.title)
    for (const set of show.sets)
      show.table(step.model, set).forEach((row, r) => row.forEach((v, d) => near(show.change(set, r, d).check, v, `${window}×${size} ${set}`)))
  }
})

test('the reader’s own text is made ready', () => {
  assert.deepStrictEqual(practiceText('  The  Cat\t“sat”.\r\n\n Ɛyɛ  '), { text: 'the cat "sat".\nɛyɛ', left: [] })
  assert.strictEqual(alphabetOf('ab\nc a'), ' abc\n')
  const emoji = practiceText('hi 😀 you ❤️')
  assert.strictEqual(emoji.text, 'hi you')
  assert.strictEqual(emoji.left.length, 1)
  const long = practiceText('abc '.repeat(5000))
  assert.ok(long.text.length === TEXT.most && long.left.length === 1)
  const many = practiceText(Array.from({ length: 300 }, (_, i) => String.fromCharCode(0x4e00 + (i % 100))).join(''))
  assert.strictEqual(new Set(many.text).size, TEXT.letters)
  assert.ok(textProblem('', 4) && textProblem('a'.repeat(50), 4) && textProblem('the ', 4) && !textProblem('the c', 4) && !textProblem('ab', 1))
  assert.deepStrictEqual(['the cat', 'abc\ndef', 'averyveryverylongword'].map(firstWords), ['the ', 'abc', 'averyver'])
})

test('the shortest text a reader may write still trains', () => {
  for (const window of WINDOWS)
    for (const size of SIZES) {
      const text = 'the cat s'.slice(0, window + 1)
      let m = newMachine({ window, size, text, own: true, rounds: 1 }, 1)
      for (let i = 0; i < 200; i++) m = engine.trainRound(m).model
      assert.ok(m.clue.flat().concat(m.answer.flat()).every((n) => Number.isFinite(n) && Math.abs(n) < 1e3), `${window} x ${size}`)
    }
})
