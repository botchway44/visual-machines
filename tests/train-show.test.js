// The numbers the training walk-through shows are the training's own numbers.
const test = require('node:test')
const assert = require('node:assert')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { loadLibrary } = require('../.test-build/library.js')
const { engine } = require('../.test-build/engine.js')
const { forwardTokens } = require('../.test-build/tokens.js')
const { blameOf, freshTokens, trainer } = require('../.test-build/train-tokens.js')
const { cardShow, tokenShow } = require('../.test-build/train-show.js')

const library = loadLibrary(async (file) => JSON.parse(readFileSync(join(__dirname, '../public/lessons', file), 'utf8')))

const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a), Math.abs(b)), `${what}: ${a} and ${b}`)
let checked = 0
const holds = (calc) => {
  checked++
  near(calc.check, calc.result, calc.title)
}
const some = (n) => Array.from(new Set([0, 1, Math.floor(n / 2), n - 1].filter((i) => i >= 0 && i < n)))

test('card machines: every sum shown is the sum the engine does', async () => {
  for (const m of (await library).cards) {
    let model = m
    for (let i = 0; i < 2; i++) model = engine.trainRound(model).model
    const step = engine.trainRound(model)
    const show = cardShow(model, step.model)
    near(show.loss, step.loss, 'loss')
    assert.deepStrictEqual([show.right, show.total], [step.right, step.total])
    for (const g of some(show.questions.length)) {
      const q = show.question(g)
      const f = engine.forward(model, q.clue)
      f.pool.forEach((v, d) => { near(show.pool(g, d).result, v, 'pool'); holds(show.pool(g, d)); holds(show.poolBlame(g, d)) })
      f.scores.forEach((v, j) => {
        near(show.score(g, j).result, v, 'score')
        near(show.share(g, j).result, f.shares[j], 'share')
        holds(show.score(g, j)); holds(show.share(g, j)); holds(show.letterBlame(g, j))
        for (const d of some(show.answers[0].length)) holds(show.way1(g, j, d))
        for (const d of some(show.size)) holds(show.way2(g, j, d))
      })
      holds(show.questionLoss(g)); holds(show.shareTotal(g))
      for (const set of show.sets) for (const j of some(show.letters.length)) { holds(show.questionPart(g, set, j, 0)); near(show.questionPart(g, set, j, 0).check, show.average(set, j, 0, g).terms[0].a, 'the part of the question we follow') }
    }
    // the blame the walk adds up is the one that moved the weight
    for (const set of show.sets)
      show.table(model, set).forEach((row, r) => row.forEach((old, d) => {
        near(old - model.step * show.weightBlame(set, r, d), show.table(step.model, set)[r][d], `${m.id} new weight`)
        if (d === 0 || (r + d) % 7 === 0) {
          holds(show.average(set, r, d, 1 % show.questions.length))
          holds(show.change(set, r, d))
        }
      }))
  }
})

test('every question is asked by itself, in the order of the text, and together they are the round', async () => {
  const model = (await library).cards.find((m) => m.id === 'final-8')
  const show = cardShow(model, engine.trainRound(model).model)
  assert.deepStrictEqual([show.questions.length, show.total], [405, 405])
  // "The clue appears 25 times, and 'c' follows it 7 times"
  const the = show.questions.map((x, g) => ({ ...x, g })).filter((x) => x.clue === 'the ')
  const c = show.letters.indexOf('c')
  assert.deepStrictEqual([the.length, the.filter((x) => x.y === c).length], [25, 7])
  for (const { g, y } of the) {
    const { shares, blame } = show.question(g)
    assert.deepStrictEqual(blame, shares.map((s, j) => s - (j === y ? 1 : 0)))
    assert.ok(show.letterBlame(g, c).title.endsWith('share it got − share it should have got'))
  }
  near(show.questions.reduce((s, _, g) => s + show.question(g).loss, 0) / 405, show.loss, 'average loss')
})

test('attention and transformer machines: every sum shown is the training’s own', async () => {
  for (const m of (await library).tokens) {
    const training = trainer(freshTokens(m, m.training.seed))
    for (let i = 0; i < 3; i++) training.round()
    const before = training.now()
    const step = training.round()
    const round = training.shown()
    assert.deepStrictEqual(round.before, before, 'the weights before the round')
    const show = tokenShow(round)
    near(show.loss, step.loss, 'loss')
    for (const e of some(round.examples.length).slice(0, 2)) {
      const { ids, targets } = round.examples[e]
      const f = show.forward(e)
      const last = ids.length - 1
      assert.deepStrictEqual(f.scores, forwardTokens(before, ids).scores)
      show.scoresAt(e, last).forEach((v, j) => near(v, f.scores[j], 'score'))
      const places = Array.from(new Set([last, targets.findIndex((y) => y >= 0)]))
      for (const i of places) {
        for (const d of some(before.cards[0].length)) holds(show.input(e, i, d))
        if (before.lastNorm) { holds(show.rescaled(e, 'last', 0, i, 1)); holds(show.averageOf(e, 'last', 0, i)); holds(show.spreadOf(e, 'last', 0, i)); holds(show.backAverage(e, 'last', 0, i, 1)); holds(show.backAverage(e, 'last', 0, i, 2)) }
        if (targets[i] >= 0) {
          holds(show.pieceLoss(e, i))
          holds(show.shareTotal(e, i))
          before.tokens.forEach((_, j) => { holds(show.letterBlame(e, i, j)); holds(show.share(e, i, j)); near(show.share(e, i, j).result, f.shares && i === last ? f.shares[j] : show.sharesAt(e, i)[j], 'share'); for (const d of some(before.cards[0].length)) holds(show.answerPart(e, i, j, d)) })
          for (let d = 0; d < before.cards[0].length; d++) { holds(show.finalBlame(e, i, d)); holds(show.topBlame(e, i, d)) }
        }
        before.blocks.forEach((block, b) => {
          for (let d = 0; d < before.cards[0].length; d++) {
            const h = show.head(d)
            for (const what of ['ask', 'label', 'content']) holds(show.made(e, what, b, i, d))
            for (const c of [show.mix, show.middle, show.middleBlame, show.contentBlame, show.askBlame, show.labelBlame, show.askedBlame, show.inBlame]) holds(c(e, b, i, d))
            if (block.norms) holds(show.rescaled(e, 'look', b, i, d))
            if (block.think) {
              holds(show.thought(e, b, i, d)); holds(show.out(e, b, i, d)); holds(show.thinkerBlame(e, b, i, d))
              if (block.norms) { holds(show.rescaled(e, 'think', b, i, d)); holds(show.rescaleBlame(e, 'think', b, i, d)); for (const kind of ['look', 'think']) { holds(show.averageOf(e, kind, b, i)); holds(show.spreadOf(e, kind, b, i)); holds(show.backAverage(e, kind, b, i, 1)); holds(show.backAverage(e, kind, b, i, 2)) } }
            }
            for (const j of show.seen(e, i)) { holds(show.lookScore(e, b, h, i, j)); holds(show.lookShare(e, b, h, i, j)); holds(show.scoreBlame(e, b, h, i, j)); holds(show.pullCalc(e, b, h, i, j)) }
            holds(show.lookTotal(e, b, h, i)); holds(show.usualPull(e, b, h, i))
          }
          if (block.think) for (let k = 0; k < block.think[0][0].length; k++) { holds(show.hidden(e, b, i, k)); holds(show.keptBlame(e, b, i, k)) }
        })
        for (const d of some(before.cards[0].length)) holds(show.cardBlame(e, ids[i], d))
      }
    }
    // every number of every table: the parts of the pieces, added and divided, are the blame that moved it
    const engineBlame = blameOf(before, round.examples).blame
    for (const table of show.tables) {
      const rows = table.rows(engineBlame)
      const sums = rows.map((r) => r.map(() => 0))
      round.examples.forEach((_, e) => sums.forEach((r, i) => r.forEach((_, d) => (r[d] += show.piecePart(e, table.key, i, d).result))))
      sums.forEach((r, i) => r.forEach((v, d) => near(v / show.total, rows[i][d], `${m.id} ${table.key} ${i} ${d}`)))
      for (const [i, d] of [[0, 0], [rows.length - 1, rows[0].length - 1]]) {
        holds(show.averaged(0, table.key, i, d))
        show.change(table.key, i, d).forEach(holds)
      }
    }
  }
  assert.ok(checked > 10000, `only ${checked}`)
})

test('a saved place is come back to exactly', async () => {
  const m = (await library).tokens.find((x) => x.id === 'transformer-write')
  const training = trainer(freshTokens(m, 1))
  for (let i = 0; i < 3; i++) training.round()
  const back = training.save()
  const first = [training.round(), training.round()]
  back()
  assert.deepStrictEqual([training.round(), training.round()], first)
})
