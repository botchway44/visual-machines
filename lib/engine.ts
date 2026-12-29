// The maths of the card machines, with every step written out: guessing, explaining and training. It gives
// the same numbers as the articles' Python (checked by tests/articles.mjs).

import { letterName, quoted, unitOf, unitValues, written } from './vocab'
import { cardMachine, run as runRecipe } from './recipe'
import { wording } from './wording'
import defaults from './wording/cards.json'
import type { Engine, Forward, Model, Step, Value } from './types'

export { letterName }
export type Question = { clue: string; answer: string }
export type Measure = { loss: number; right: number; total: number }
export type Counted = { id: number; letter: string; count: number; share: number }
type Ref = NonNullable<Step['refs']>[number]

/** Limits that keep a pasted model from freezing the page. */
export const LIMITS = {
  letters: 200, context: 64, size: 128, pool: 512, table: 20000,
  text: 100000, questions: 1000, work: 5e7, traced: 8,
}

// ---------- small helpers ----------

/** The cards used to score letters: the answer cards, or the clue cards when one card does both jobs. */
export function answerCards(model: Model): number[][] {
  return model.answer ?? model.clue
}

/** Make typed text safe for forward and trace: drop letters without a card (trying lower case),
 *  and keep the last `context` letters. It does not pad. */
export function cleanClue(model: Model, typed: string): string {
  let known = ''
  for (let i = 0; i < typed.length; i++) {
    const ch = typed[i]
    if (model.alphabet.indexOf(ch) >= 0) known += ch
    else if (model.alphabet.indexOf(ch.toLowerCase()) >= 0) known += ch.toLowerCase()
  }
  return known.slice(-model.context)
}

/** The clue the machine really reads, and how many letters at the front are filler spaces. */
export function prepareClue(model: Model, typed: string): { clue: string; filler: number } {
  let clue = typed.slice(-model.context)
  let filler = 0
  if (model.pooling === 'join') {
    if (clue.length < model.context && model.alphabet.indexOf(' ') < 0)
      throw new Error(`This model needs a clue of exactly ${model.context} letters.`)
    while (clue.length < model.context) {
      clue = ' ' + clue
      filler++
    }
  } else if (clue.length === 0) throw new Error('The clue is empty. Type at least one letter.')
  return { clue, filler }
}

/** The practice questions: model.questions if given, else every window of model.text. */
export function questionsOf(model: Model): Question[] {
  if (model.questions) return model.questions
  const out: Question[] = []
  const text = model.text ?? ''
  for (let i = 0; i + model.context < text.length; i++) {
    const clue = text.slice(i, i + model.context)
    const answer = text[i + model.context]
    let known = model.alphabet.indexOf(answer) >= 0
    for (let k = 0; k < clue.length; k++) known = known && model.alphabet.indexOf(clue[k]) >= 0
    if (known) out.push({ clue, answer })
  }
  return out
}

/** What follows this clue in the practice text (or in the fixed questions, when there is no text). */
export function count(model: Model, typed: string): { clue: string; total: number; counts: Counted[] } {
  const clue = typed.slice(-model.context)
  const found: number[] = model.alphabet.split('').map(() => 0)
  let total = 0
  const add = (ch: string) => {
    const id = model.alphabet.indexOf(ch)
    if (id >= 0) {
      found[id]++
      total++
    }
  }
  if (clue) {
    if (model.text && !model.questions) {
      for (let at = model.text.indexOf(clue); at >= 0 && at + clue.length < model.text.length; at = model.text.indexOf(clue, at + 1))
        add(model.text[at + clue.length])
    } else
      questionsOf(model).forEach((q) => {
        if (q.clue.slice(-clue.length) === clue) add(q.answer)
      })
  }
  const counts = found
    .map((n, id) => ({ id, letter: model.alphabet[id], count: n, share: total ? n / total : 0 }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count || a.id - b.id)
  return { clue, total, counts }
}

function idsOf(model: Model, clue: string): number[] {
  const ids: number[] = []
  for (let i = 0; i < clue.length; i++) {
    const id = model.alphabet.indexOf(clue[i])
    if (id < 0) throw new Error(`There is no card for the letter ${letterName(clue[i])}.`)
    ids.push(id)
  }
  return ids
}

function run(model: Model, ids: number[]) {
  // the sums, and their order, come from this machine's recipe
  const pass = runRecipe(cardMachine(model), ids)
  const pool = Array.from(pass.last)
  const scores = Array.from(pass.scores)
  // Softmax: take the biggest score away first, so e^score never gets too large. The shares are the same.
  const top = Math.max.apply(null, scores)
  const e = scores.map((s) => Math.exp(s - top))
  let total = 0
  for (let j = 0; j < e.length; j++) total += e[j]
  const shares = e.map((x) => x / total)
  let guess = 0
  for (let j = 1; j < shares.length; j++) if (shares[j] > shares[guess]) guess = j
  return { ids, pool, scores, e, total, top, shares, guess }
}

/** -ln(share of y), still correct when the share is too small to store. */
export function lossOf(r: Pick<ReturnType<typeof run>, 'shares' | 'scores' | 'total' | 'top'>, y: number): number {
  return r.shares[y] > 1e-300 ? -Math.log(r.shares[y]) : Math.log(r.total) + r.top - r.scores[y]
}

function forward(model: Model, typed: string): Forward {
  const r = run(model, idsOf(model, prepareClue(model, typed).clue))
  return { ids: r.ids, pool: r.pool, scores: r.scores, shares: r.shares, guess: r.guess }
}

// ---------- training ----------

type Group = { clue: string; answers: number[]; counts: number[] }

function groupQuestions(model: Model): Group[] {
  const byClue: Record<string, Group> = {}
  const groups: Group[] = []
  questionsOf(model).forEach((q) => {
    const key = '#' + q.clue
    let g = byClue[key]
    if (!g) {
      g = byClue[key] = { clue: q.clue, answers: [], counts: [] }
      groups.push(g)
    }
    const y = model.alphabet.indexOf(q.answer)
    const at = g.answers.indexOf(y)
    if (at < 0) {
      g.answers.push(y)
      g.counts.push(1)
    } else g.counts[at] += 1
  })
  return groups
}

/** Average loss and number of right guesses over all practice questions. */
export function evaluate(model: Model): Measure {
  let loss = 0
  let right = 0
  let total = 0
  groupQuestions(model).forEach((g) => {
    const r = run(model, idsOf(model, g.clue))
    g.answers.forEach((y, k) => {
      loss += g.counts[k] * lossOf(r, y)
      total += g.counts[k]
      if (y === r.guess) right += g.counts[k]
    })
  })
  return { loss: total ? loss / total : 0, right, total }
}

const zeros = (rows: number, cols: number) =>
  Array.from({ length: rows }, () => Array.from({ length: cols }, () => 0))

/** The guess for one clue of the practice. Questions with the same clue get the same guess. */
export type ClueGuess = { clue: string } & ReturnType<typeof run>

/** The blame of a whole round, not yet divided by the number of questions. Nothing is changed.
 *  With `keep`, the guess for every clue is kept too, so that it can be shown. */
export function cardBlame(model: Model, keep?: ClueGuess[]) {
  const letters = model.alphabet.length
  const size = model.clue[0].length
  const answers = answerCards(model)
  const width = answers[0].length
  const clueBlame = zeros(letters, size)
  const answerBlame = model.answer ? zeros(letters, width) : clueBlame
  let loss = 0
  let right = 0
  let total = 0

  groupQuestions(model).forEach((g) => {
    const r = run(model, idsOf(model, g.clue))
    let n = 0
    const want = Array.from({ length: letters }, () => 0)
    g.answers.forEach((y, k) => {
      const times = g.counts[k]
      n += times
      want[y] = times
      loss += times * lossOf(r, y)
      if (y === r.guess) right += times
    })
    total += n
    const blame = r.shares.map((s, j) => s * n - want[j])
    const poolBlame = Array.from({ length: width }, () => 0)
    for (let j = 0; j < letters; j++)
      for (let d = 0; d < width; d++) poolBlame[d] += blame[j] * answers[j][d]
    for (let j = 0; j < letters; j++) // Way 1: the answer cards
      for (let d = 0; d < width; d++) answerBlame[j][d] += blame[j] * r.pool[d]
    r.ids.forEach((id, p) => { // Way 2: the clue cards
      for (let d = 0; d < size; d++)
        clueBlame[id][d] += model.pooling === 'join' ? poolBlame[p * size + d] : poolBlame[d] / r.ids.length
    })
    keep?.push({ clue: g.clue, ...r })
  })

  if (!total) throw new Error('There is nothing to practise on: the model needs text or questions.')
  return { clueBlame, answerBlame, loss, right, total }
}

function trainRound(model: Model) {
  const { clueBlame, answerBlame, loss, right, total } = cardBlame(model)
  const move = (cards: number[][], blame: number[][]) =>
    cards.map((card, i) => card.map((x, d) => x - (model.step * blame[i][d]) / total))
  const next: Model = {
    ...model,
    clue: move(model.clue, clueBlame),
    answer: model.answer ? move(model.answer, answerBlame) : null,
  }
  return { model: next, loss: loss / total, right, total }
}

// ---------- checking a pasted model ----------

function validate(json: unknown): string | null {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return 'The model must be a JSON object.'
  const m = json as Record<string, any>
  for (const key of ['id', 'name', 'about', 'alphabet'])
    if (typeof m[key] !== 'string') return `"${key}" must be text.`
  const letters: number = m.alphabet.length
  if (letters < 2) return '"alphabet" needs at least 2 letters.'
  if (letters > LIMITS.letters) return `"alphabet" can have at most ${LIMITS.letters} letters.`
  for (let i = 0; i < letters; i++)
    if (m.alphabet.indexOf(m.alphabet[i]) !== i) return `The letter ${letterName(m.alphabet[i])} is in "alphabet" twice.`
  if (!Number.isInteger(m.context) || m.context < 1 || m.context > LIMITS.context)
    return `"context" must be a whole number from 1 to ${LIMITS.context}.`
  if (m.pooling !== 'average' && m.pooling !== 'join') return '"pooling" must be "average" or "join".'
  if (typeof m.step !== 'number' || !isFinite(m.step) || m.step <= 0) return '"step" must be a number above 0.'

  const table = (rows: unknown, name: string, width: number | null): string | null => {
    if (!Array.isArray(rows) || rows.length !== letters) return `"${name}" needs ${letters} cards, one for every letter.`
    const need = width ?? (Array.isArray(rows[0]) ? rows[0].length : 0)
    for (let i = 0; i < letters; i++) {
      const card = rows[i]
      if (!Array.isArray(card) || card.length === 0) return `Every card in "${name}" must be a list of numbers.`
      if (card.length !== need) return `Every card in "${name}" needs ${need} numbers.`
      if (need > LIMITS.pool) return `The cards in "${name}" are too long for this page.`
      for (let d = 0; d < card.length; d++)
        if (typeof card[d] !== 'number' || !isFinite(card[d])) return `"${name}" has a value that is not a number.`
    }
    return null
  }
  const clueProblem = table(m.clue, 'clue', null)
  if (clueProblem) return clueProblem
  const size: number = m.clue[0].length
  if (size > LIMITS.size) return `A clue card can have at most ${LIMITS.size} numbers.`
  const width = m.pooling === 'join' ? size * m.context : size
  if (width > LIMITS.pool || width * letters > LIMITS.table) return 'This model is too large for this page.'
  if (m.answer === null) {
    if (width !== size) return 'With one card for both jobs, a joined pool is longer than a card. Use "average" or give "answer" cards.'
  } else {
    const problem = table(m.answer, 'answer', width)
    if (problem) return problem
  }

  const known = (s: string) => {
    for (let i = 0; i < s.length; i++) if (m.alphabet.indexOf(s[i]) < 0) return s[i]
    return null
  }
  let practice = 0
  if (m.text !== undefined) {
    if (typeof m.text !== 'string') return '"text" must be text.'
    if (m.text.length > LIMITS.text) return `"text" can have at most ${LIMITS.text} letters.`
    const bad = known(m.text)
    if (bad !== null) return `"text" has the letter ${letterName(bad)}, which has no card.`
    practice = m.text.length
  }
  if (m.questions !== undefined) {
    if (!Array.isArray(m.questions) || m.questions.length === 0) return '"questions" must be a list with at least one question.'
    if (m.questions.length > LIMITS.questions) return `"questions" can have at most ${LIMITS.questions} questions.`
    for (const q of m.questions) {
      if (!q || typeof q.clue !== 'string' || typeof q.answer !== 'string') return 'Every question needs a "clue" and an "answer".'
      if (q.clue.length < 1 || q.clue.length > m.context || (m.pooling === 'join' && q.clue.length !== m.context))
        return `A question's clue has the wrong length. This model reads ${m.context} letters.`
      if (q.answer.length !== 1) return 'Every answer must be one letter.'
      const bad = known(q.clue + q.answer)
      if (bad !== null) return `A question has the letter ${letterName(bad)}, which has no card.`
    }
    practice = m.questions.length
  }
  if (m.things !== undefined) {
    const named = (t: any) => !!t && typeof t.name === 'string' && t.name !== '' && (t.face === undefined || (typeof t.face === 'string' && /^[a-z0-9-]+$/.test(t.face)))
    if (!Array.isArray(m.things) || m.things.length !== letters || !m.things.every(named)) return `"things" needs ${letters} names, one for every card.`
    if (new Set(m.things.map((t: any) => t.name)).size !== letters) return 'Two of the "things" have the same name.'
  }
  if (m.unit !== undefined && !(m.unit && typeof m.unit.one === 'string' && typeof m.unit.many === 'string')) return '"unit" needs "one" and "many".'
  if (m.start !== undefined && typeof m.start !== 'string') return '"start" must be text.'
  const line = (v: unknown) => v === undefined || typeof v === 'string'
  if (m.python !== undefined && !(m.python && line(m.python.make) && line(m.python.ready) && (m.python.make || m.python.fresh === true))) return '"python" needs "fresh": true, or the lines that "make" the machine.'
  if (m.training !== undefined) {
    const { rounds, seed } = m.training ?? {}
    if (!m.training || typeof m.training !== 'object') return '"training" must be an object.'
    if (rounds !== undefined && !(Number.isInteger(rounds) && rounds >= 1 && rounds <= 100000)) return '"training.rounds" must be a whole number from 1 to 100000.'
    if (seed !== undefined && !Number.isInteger(seed)) return '"training.seed" must be a whole number.'
  }
  if (practice * letters * width > LIMITS.work) return 'This model and its practice text are too large to train on this page.'
  return null
}

// ---------- writing numbers in KaTeX ----------

/** A number with 3 decimals. Very small or very large numbers use powers of ten. */
export function num(x: number): string {
  if (!isFinite(x)) return x > 0 ? '\\infty' : '-\\infty'
  const a = Math.abs(x)
  if (a !== 0 && (a < 0.0005 || a >= 1e7)) {
    const [m, p] = x.toExponential(2).split('e')
    return `${m} \\times 10^{${Number(p)}}`
  }
  const s = x.toFixed(3)
  return s === '-0.000' ? '0.000' : s
}

/** The same, in brackets when negative or written with a power of ten. */
export function br(x: number): string {
  const s = num(x)
  return x < 0 || s.indexOf('times') >= 0 ? `(${s})` : s
}

export const percent = (x: number) => `${(100 * x).toFixed(1)}\\%`

const SPECIAL: Record<string, string> = {
  '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', $: '\\$', '&': '\\&', '#': '\\#', '%': '\\%',
  _: '\\_', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}',
}
export function tex(ch: string): string {
  if (ch === ' ') return '\\text{space}'
  if (ch === '\n') return '\\text{new line}'
  return `\\text{‘${SPECIAL[ch] ?? ch}’}`
}

/** left = a + b + c ... = result, broken into lines of `per` terms, optionally divided. */
export function longSum(left: string, terms: string[], result: string, per = 4, divide?: number): string {
  const lines: string[] = []
  for (let i = 0; i < terms.length; i += per) lines.push(terms.slice(i, i + per).join(' + '))
  if (divide !== undefined) {
    lines[0] = `\\big( ${lines[0]}`
    lines[lines.length - 1] += ` \\big) \\div ${divide}`
  }
  const body = lines.map((l, i) => (i === 0 ? `${left} &= ${l}` : `&\\quad + ${l}`)).join(' \\\\ ')
  return `\\begin{aligned} ${body} \\\\ &= ${result} \\end{aligned}`
}

/** A list of numbers in square brackets, 4 on a line. */
export function vector(values: number[]): string {
  if (values.length <= 4) return `[\\, ${values.map(num).join(',\\; ')} \\,]`
  const lines: string[] = []
  for (let i = 0; i < values.length; i += 4) lines.push(values.slice(i, i + 4).map(num).join(' & '))
  lines[lines.length - 1] += ' & '.repeat((4 - (values.length % 4)) % 4)
  return `\\left[ \\begin{matrix} ${lines.join(' \\\\ ')} \\end{matrix} \\right]`
}

const numbered = (values: number[]): Value[] => values.map((value, d) => ({ label: `number ${d + 1}`, value }))
const range = (n: number) => Array.from({ length: n }, (_, i) => i)

/** a_1 × b_1 + ... written with the first terms and the last one. */
function pattern(a: string, b: string, width: number): string {
  const term = (i: number) => `${a}_{${i}} \\times ${b}_{${i}}`
  if (width <= 4) return range(width).map((i) => term(i + 1)).join(' + ')
  return `${term(1)} + ${term(2)} + \\dots + ${term(width)}`
}

// ---------- the explained trace ----------

const BLAME_RULE = '\\begin{aligned} \\text{blame} = {} & \\text{share it got} \\\\ {} - {} & \\text{share it should have got} \\end{aligned}'

const CHANGE_RULE = '\\text{new} = \\text{old} - \\text{step size} \\times \\text{blame}'

function words(model: Model) {
  const abc = model.alphabet
  const one = !model.answer
  return {
    abc,
    one,
    unit: unitOf(model).one,
    letters: abc.split(''),
    name: (j: number) => quoted(model, j),
    key: (j: number) => (abc[j] === ' ' ? 'space' : abc[j] === '\n' ? 'newline' : abc[j]),
    clueCard: one ? 'card' : 'clue card',
    answerCard: one ? 'card' : 'answer card',
    say: wording(defaults, model.wording, {
      card: one ? 'card' : 'clue card',
      Card: one ? 'Card' : 'Clue card',
      answerCard: one ? 'card' : 'answer card',
      aCard: one ? 'a card' : 'an answer card',
      size: model.clue[0].length,
      numberWord: model.clue[0].length === 1 ? 'number' : 'numbers',
      count: abc.length,
      ...unitValues(model),
    }),
    answerWord: one ? 'card' : 'answer\\ card',
    answerTable: (one ? 'clue' : 'answer') as 'clue' | 'answer',
    perLetter: (values: number[]): Value[] => values.map((value, j) => ({ label: quoted(model, j), value })),
  }
}

/** The update steps, from the blame on every card (for one-card models all of it is in clueBlame). */
function updateSteps(model: Model, clueBlame: number[][], answerBlame: number[][] | null, inClue: number[]): Step[] {
  const { one, letters, name, key, say } = words(model)
  const step = model.step
  const changeCard = (id: string, title: string, table: 'clue' | 'answer', j: number, old: number[], b: number[]): Step => {
    const next = old.map((x, d) => x - step * b[d])
    return {
      id, phase: 'update', title, letter: j,
      explain: say('calc.change.explain'),
      formula: CHANGE_RULE,
      result: numbered(next),
      refs: [{ table, row: j, cols: range(old.length) }],
      children: next.map((value, d): Step => ({
        id: `${id}/${d}`, phase: 'update', title: say('calc.change-number.title', { title, number: d + 1 }),
        explain: say(`calc.change-number.explain.${b[d] > 0 ? 'down' : b[d] < 0 ? 'up' : 'stay'}`),
        formula: CHANGE_RULE,
        numbers: `${br(old[d])} - ${num(step)} \\times ${br(b[d])} = ${num(value)}`,
        result: [{ label: `number ${d + 1}`, value }], letter: j,
        refs: [{ table, row: j, cols: [d] }, { table: 'blame', row: j, cols: [d] }],
      })),
    }
  }
  if (one)
    return [{
      id: 'update/card', phase: 'update', title: say('calc.change-cards.title'),
      explain: say('calc.change-cards.explain'),
      children: letters.map((_, j) => changeCard(`update/card/${key(j)}`, say('calc.change-card.title', { letter: name(j) }), 'clue', j, model.clue[j], clueBlame[j])),
    }]
  return [
    {
      id: 'update/answer', phase: 'update', title: say('calc.change-answers.title'),
      explain: say('calc.change-answers.explain'),
      children: letters.map((_, j) => changeCard(`update/answer/${key(j)}`, say('calc.change-answer.title', { letter: name(j) }), 'answer', j, model.answer![j], answerBlame![j])),
    },
    {
      id: 'update/clue', phase: 'update', title: say('calc.change-clues.title'),
      explain: say('calc.change-clues.explain'),
      // The ids count places in this list, so they do not depend on which letters were typed.
      children: inClue.map((j, k) => changeCard(`update/clue/${k}`, say('calc.change-clue.title', { letter: name(j) }), 'clue', j, model.clue[j], clueBlame[j])),
    },
  ]
}

function build(model: Model, typed: string, answer?: string) {
  const { clue, filler } = prepareClue(model, typed)
  const ids = idsOf(model, clue)
  const r = run(model, ids)
  const { abc, one, unit, letters, name, key, clueCard, answerWord, answerTable, perLetter, say } = words(model)
  const cards = answerCards(model)
  const size = model.clue[0].length
  const width = r.pool.length
  const n = ids.length
  const join = model.pooling === 'join'
  const y = answer ? abc.indexOf(answer) : -1
  if (answer && y < 0) throw new Error(`There is no card for the letter ${letterName(answer)}.`)
  const g = r.guess
  // Long lists of letters show the guess and the right letter first.
  const first = y >= 0 && y !== g ? [g, y] : [g]
  const order = first.concat(range(abc.length).filter((j) => first.indexOf(j) < 0))
  const isFiller = (p: number) => p < filler
  /** a step that shows many numbers at once; `about` names its words */
  const summary = (id: string, phase: Step['phase'], about: string, result: Value[], refs?: Ref[]): Step =>
    ({ id, phase, title: say(`calc.${about}.title`, { width }), explain: say(`calc.${about}.explain`), result, refs })
  const best = range(abc.length)
    .sort((a, b) => r.shares[b] - r.shares[a] || a - b)
    .slice(0, 5)
    .map((j) => ({ label: name(j), value: r.shares[j] }))
  const steps: Step[] = []

  // IDs
  steps.push({
    id: 'ids', phase: 'ids', title: say('calc.ids.title'),
    explain: filler
      ? say('calc.ids.explain.filler', { filler, spacesWere: filler === 1 ? 'space was' : 'spaces were' })
      : say('calc.ids.explain'),
    formula: '\\text{ID} = \\text{place of the letter in the list, counting from } 0',
    result: ids.map((id) => ({ label: name(id), value: id })),
    children: ids.map((id, p): Step => ({
      id: `ids/${p}`, phase: 'ids', title: say(`calc.id.title${isFiller(p) ? '.filler' : ''}`, { place: p + 1, letter: name(id) }),
      explain: isFiller(p) ? say('calc.id.explain.filler') : say('calc.id.explain', { letter: name(id), id }),
      numbers: `\\text{ID}(${tex(abc[id])}) = ${id}`,
      result: [{ label: name(id), value: id }], letter: id,
    })),
  })

  // cards
  steps.push({
    id: 'cards', phase: 'cards', title: say('calc.cards.title'),
    explain: say('calc.cards.explain'),
    formula: `\\text{${clueCard} of a ${unit}} = \\text{row number ID of the table}`,
    refs: ids.map((id): Ref => ({ table: 'clue', row: id, cols: range(size) })),
    children: ids.map((id, p): Step => ({
      id: `cards/${p}`, phase: 'cards', title: say(`calc.card.title${isFiller(p) ? '.filler' : ''}`, { place: p + 1, letter: name(id) }),
      explain: say('calc.card.explain', { id }),
      numbers: `\\text{${clueCard}}(${tex(abc[id])}) = ${vector(model.clue[id])}`,
      result: numbered(model.clue[id]), letter: id,
      refs: [{ table: 'clue', row: id, cols: range(size) }],
    })),
  })

  // pool
  const poolRefs: Ref[] = [{ table: 'pool', cols: range(width) }]
  const poolSteps = r.pool.map((value, d): Step => {
    if (join) {
      const p = Math.floor(d / size)
      const at = d - p * size
      return {
        id: `pool/${d}`, phase: 'pool', title: say('calc.pool-number.title', { number: d + 1 }),
        explain: say('calc.pool-number.explain.join', { at: at + 1, place: p + 1, letter: name(ids[p]) }),
        formula: `\\text{pool}_{${d + 1}} = \\text{number ${at + 1} on the card of ${unit} ${p + 1}}`,
        numbers: `\\text{pool}_{${d + 1}} = ${num(value)}`,
        result: [{ label: `pool ${d + 1}`, value }], letter: ids[p],
        refs: [{ table: 'clue', row: ids[p], cols: [at] }, { table: 'pool', cols: [d] }],
      }
    }
    return {
      id: `pool/${d}`, phase: 'pool', title: say('calc.pool-number.title', { number: d + 1 }),
      explain: say('calc.pool-number.explain.average', { number: d + 1, read: n }),
      formula: `\\text{pool}_{${d + 1}} = \\dfrac{\\text{sum of number ${d + 1} on the ${n} cards}}{${n}}`,
      numbers: longSum(`\\text{pool}_{${d + 1}}`, ids.map((id) => br(model.clue[id][d])), num(value), 4, n),
      result: [{ label: `pool ${d + 1}`, value }],
      refs: ids.map((id): Ref => ({ table: 'clue', row: id, cols: [d] })).concat({ table: 'pool', cols: [d] }),
    }
  })
  if (width > 8) poolSteps.unshift(summary('pool/all', 'pool', 'pool-all', numbered(r.pool), poolRefs))
  steps.push({
    id: 'pool', phase: 'pool', title: say('calc.pool.title'),
    explain: say(`calc.pool.explain.${join ? 'join' : 'average'}`, { read: n, width }),
    formula: join
      ? '\\text{pool} = [\\, \\text{card}_1,\\; \\text{card}_2,\\; \\dots \\,]'
      : '\\text{pool}_i = \\dfrac{\\text{card}_{1,i} + \\text{card}_{2,i} + \\dots + \\text{card}_{n,i}}{n}',
    numbers: `\\text{pool} = ${vector(r.pool)}`,
    result: numbered(r.pool), refs: poolRefs, children: poolSteps,
  })

  // scores
  const scoreSteps = order.map((j): Step => {
    const card = cards[j]
    const products = card.map((w, d) => w * r.pool[d])
    const refs: Ref[] = [{ table: answerTable, row: j, cols: range(width) }, { table: 'pool', cols: range(width) }, { table: 'score', row: j }]
    const multiply = products.map((value, d): Step => ({
      id: `score/${key(j)}/${d}`, phase: 'scores', title: say('calc.multiply.title', { letter: name(j), number: d + 1 }),
      explain: say('calc.multiply.explain', { letter: name(j), number: d + 1 }),
      formula: `\\text{${answerWord}}_{${d + 1}} \\times \\text{pool}_{${d + 1}}`,
      numbers: `${br(card[d])} \\times ${br(r.pool[d])} = ${num(value)}`,
      result: [{ label: `product ${d + 1}`, value }], letter: j,
      refs: [{ table: answerTable, row: j, cols: [d] }, { table: 'pool', cols: [d] }],
    }))
    multiply.push({
      id: `score/${key(j)}/sum`, phase: 'scores', title: say('calc.add.title', { letter: name(j) }),
      explain: say('calc.add.explain', { width }),
      numbers: longSum('\\text{score}', products.map(br), num(r.scores[j])),
      result: [{ label: `score of ${name(j)}`, value: r.scores[j] }], letter: j,
      refs: [{ table: 'score', row: j }],
    })
    return {
      id: `score/${key(j)}`, phase: 'scores', title: say('calc.score.title', { letter: name(j) }),
      explain: say('calc.score.explain', { letter: name(j) }),
      formula: `\\text{score} = ${pattern(`\\text{${answerWord}}`, '\\text{pool}', width)}`,
      numbers: longSum(`\\text{score}(${tex(abc[j])})`, card.map((w, d) => `${br(w)} \\times ${br(r.pool[d])}`), num(r.scores[j]), 2),
      result: [{ label: `score of ${name(j)}`, value: r.scores[j] }], letter: j, refs, children: multiply,
    }
  })
  steps.push({
    id: 'scores', phase: 'scores', title: say('calc.scores.title'),
    explain: say('calc.scores.explain'),
    formula: `\\text{score} = ${pattern(`\\text{${answerWord}}`, '\\text{pool}', width)}`,
    result: perLetter(r.scores),
    children: [summary('scores/all', 'scores', 'scores-all', perLetter(r.scores))].concat(scoreSteps),
  })

  // shares
  // For big scores we show the version that takes the biggest score away, as the computer does.
  const shifted = r.top > 20
  const scale = shifted ? 1 : Math.exp(r.top)
  const e = r.e.map((x) => x * scale)
  const total = r.total * scale
  const eName = shifted ? 'e^{\\text{score} - \\text{biggest score}}' : 'e^{\\text{score}}'
  const power = (j: number) => (shifted ? `${num(r.scores[j])} - ${br(r.top)}` : num(r.scores[j]))
  const note = shifted ? ` ${say('calc.shares.shifted')}` : ''
  steps.push({
    id: 'shares', phase: 'shares', title: say('calc.shares.title'),
    explain: say('calc.shares.explain', { note }),
    formula: `\\text{share} = \\dfrac{${eName}}{\\text{total of all } ${eName}}`,
    result: perLetter(r.shares),
    children: [
      {
        id: 'shares/exp', phase: 'shares', title: say('calc.powers.title'),
        explain: say('calc.powers.explain', { note }),
        formula: eName, result: perLetter(e),
        children: [summary('exp/all', 'shares', 'powers-all', perLetter(e))].concat(order.map((j): Step => ({
          id: `exp/${key(j)}`, phase: 'shares', title: say('calc.power.title', { letter: name(j) }),
          explain: say('calc.power.explain', { letter: name(j) }),
          formula: eName, numbers: `e^{${power(j)}} = ${num(e[j])}`,
          result: [{ label: name(j), value: e[j] }], letter: j, refs: [{ table: 'score', row: j }],
        }))),
      },
      {
        id: 'shares/total', phase: 'shares', title: say('calc.total.title'),
        explain: say('calc.total.explain'),
        numbers: longSum('\\text{total}', e.map(num), num(total)),
        result: [{ label: 'total', value: total }],
      },
      {
        id: 'shares/each', phase: 'shares', title: say('calc.divide.title'),
        explain: say('calc.divide.explain'),
        formula: `\\text{share} = ${eName} \\div \\text{total}`, result: perLetter(r.shares),
        children: [summary('share/all', 'shares', 'shares-all', perLetter(r.shares))].concat(order.map((j): Step => ({
          id: `share/${key(j)}`, phase: 'shares', title: say('calc.share.title', { letter: name(j) }),
          explain: say('calc.share.explain', { letter: name(j) }),
          formula: `\\text{share} = ${eName} \\div \\text{total}`,
          numbers: `${num(e[j])} \\div ${num(total)} = ${num(r.shares[j])} = ${percent(r.shares[j])}`,
          result: [{ label: name(j), value: r.shares[j] }], letter: j, refs: [{ table: 'share', row: j }],
        }))),
      },
    ],
  })

  // guess
  steps.push({
    id: 'guess', phase: 'guess', title: say('calc.guess.title', { letter: name(g) }),
    explain: say('calc.guess.explain', { letter: name(g) }),
    formula: `\\text{guess} = \\text{the ${unit} with the biggest share}`,
    numbers: `\\text{guess} = ${tex(abc[g])} \\quad (${percent(r.shares[g])})`,
    result: best, letter: g, refs: [{ table: 'share', row: g }],
  })

  if (y < 0) return { steps, clue, ids, r, y, loss: 0, clueBlame: null, answerBlame: null }

  // loss
  const loss = lossOf(r, y)
  steps.push({
    id: 'loss', phase: 'loss', title: say('calc.loss.title'),
    explain: say('calc.loss.explain', { letter: name(y) }),
    formula: `\\text{loss} = -\\ln(\\text{share of the right ${unit}})`,
    numbers: `-\\ln(${num(r.shares[y])}) = ${num(loss)}`,
    result: [{ label: 'loss', value: loss }], letter: y, refs: [{ table: 'share', row: y }],
  })

  // blame
  const blame = r.shares.map((s, j) => s - (j === y ? 1 : 0))
  const way1 = cards.map((_, j) => r.pool.map((x) => blame[j] * x))
  const poolBlame = r.pool.map((_, d) => {
    let sum = 0
    for (let j = 0; j < abc.length; j++) sum += blame[j] * cards[j][d]
    return sum
  })
  const way2 = ids.map((_, p) => range(size).map((d) => (join ? poolBlame[p * size + d] : poolBlame[d] / n)))
  // All the blame on each clue card: a letter that is twice in the clue gets two parts.
  const clueBlame = zeros(abc.length, size)
  ids.forEach((id, p) => way2[p].forEach((b, d) => (clueBlame[id][d] += b)))
  const inClue = ids.filter((id, p) => ids.indexOf(id) === p)
  if (one) way1.forEach((row, j) => row.forEach((b, d) => (clueBlame[j][d] += b)))

  const poolBlameSteps = poolBlame.map((value, d): Step => {
    const part = (j: number) => blame[j] * cards[j][d]
    const parts = order.map((j): Step => ({
      id: `poolblame/${d}/${key(j)}`, phase: 'blame', title: say('calc.pool-part.title', { number: d + 1, letter: name(j) }),
      explain: say('calc.pool-part.explain', { number: d + 1, letter: name(j) }),
      numbers: `${br(blame[j])} \\times ${br(cards[j][d])} = ${num(part(j))}`,
      result: [{ label: name(j), value: part(j) }], letter: j,
      refs: [{ table: 'blame', row: j }, { table: answerTable, row: j, cols: [d] }],
    }))
    parts.push({
      id: `poolblame/${d}/sum`, phase: 'blame', title: say('calc.pool-parts.title', { number: d + 1 }),
      explain: say('calc.pool-parts.explain'),
      numbers: longSum(`\\text{pool blame}_{${d + 1}}`, letters.map((_, j) => br(part(j))), num(value)),
      result: [{ label: `pool blame ${d + 1}`, value }], refs: [{ table: 'blame', cols: [d] }],
    })
    return {
      id: `poolblame/${d}`, phase: 'blame', title: say('calc.pool-blame-number.title', { number: d + 1 }),
      explain: say('calc.pool-blame-number.explain', { number: d + 1 }),
      numbers: longSum(`\\text{pool blame}_{${d + 1}}`, letters.map((_, j) => `${br(blame[j])} \\times ${br(cards[j][d])}`), num(value), 2),
      result: [{ label: `pool blame ${d + 1}`, value }], refs: [{ table: 'blame', cols: [d] }], children: parts,
    }
  })
  if (width > 8) poolBlameSteps.unshift(summary('poolblame/all', 'blame', 'pool-blame-all', numbered(poolBlame)))

  const blameChildren: Step[] = [
    {
      id: 'blame/letters', phase: 'blame', title: say('calc.blame-letters.title'),
      explain: say('calc.blame-letters.explain'),
      formula: BLAME_RULE,
      result: perLetter(blame),
      children: [summary('blame/letter/all', 'blame', 'blame-letters-all', perLetter(blame))].concat(order.map((j): Step => ({
        id: `blame/letter/${key(j)}`, phase: 'blame', title: say('calc.blame-letter.title', { letter: name(j) }),
        explain: say(`calc.blame-letter.explain.${j === y ? 'right' : 'wrong'}`, { letter: name(j) }),
        formula: BLAME_RULE,
        numbers: `${num(r.shares[j])} - ${j === y ? 1 : 0} = ${num(blame[j])}`,
        result: [{ label: name(j), value: blame[j] }], letter: j,
        refs: [{ table: 'share', row: j }, { table: 'blame', row: j }],
      }))),
    },
    {
      id: 'blame/way1', phase: 'blame', title: say('calc.way1.title'),
      explain: say('calc.way1.explain'),
      formula: `\\text{Way 1}_i = \\text{blame of the ${unit}} \\times \\text{pool}_i`,
      children: [summary('way1/all', 'blame', 'way1-all', perLetter(blame))].concat(order.map((j): Step => ({
        id: `way1/${key(j)}`, phase: 'blame', title: say('calc.way1-letter.title', { letter: name(j) }),
        explain: say('calc.way1-letter.explain', { letter: name(j) }),
        formula: '\\text{Way 1}_i = \\text{blame} \\times \\text{pool}_i',
        numbers: `\\begin{aligned} \\text{Way 1}(${tex(abc[j])}) &= ${br(blame[j])} \\times ${vector(r.pool)} \\\\ &= ${vector(way1[j])} \\end{aligned}`,
        result: numbered(way1[j]), letter: j,
        refs: [{ table: 'blame', row: j }, { table: 'pool', cols: range(width) }, { table: answerTable, row: j, cols: range(width) }],
        children: way1[j].map((value, d): Step => ({
          id: `way1/${key(j)}/${d}`, phase: 'blame', title: say('calc.way1-number.title', { letter: name(j), number: d + 1 }),
          explain: say('calc.way1-number.explain', { letter: name(j), number: d + 1 }),
          numbers: `${br(blame[j])} \\times ${br(r.pool[d])} = ${num(value)}`,
          result: [{ label: `number ${d + 1}`, value }], letter: j,
          refs: [{ table: 'pool', cols: [d] }, { table: answerTable, row: j, cols: [d] }],
        })),
      }))),
    },
    {
      id: 'blame/pool', phase: 'blame', title: say('calc.pool-blame.title'),
      explain: say('calc.pool-blame.explain'),
      formula: `\\begin{aligned} \\text{pool blame}_i &= \\text{blame}_1 \\times \\text{card}_{1,i} + \\text{blame}_2 \\times \\text{card}_{2,i} \\\\ &\\quad + \\dots \\text{ (one part for every ${unit})} \\end{aligned}`,
      numbers: `\\text{pool blame} = ${vector(poolBlame)}`,
      result: numbered(poolBlame), refs: [{ table: 'blame', cols: range(width) }],
      children: poolBlameSteps,
    },
    {
      id: 'blame/way2', phase: 'blame', title: say('calc.way2.title'),
      explain: say(`calc.way2.explain.${join ? 'join' : 'average'}`, { read: n }),
      formula: join
        ? '\\text{Way 2} = \\text{pool blame at the places of this card}'
        : `\\text{Way 2}_i = \\text{pool blame}_i \\div ${n}`,
      children: ids.map((id, p): Step => ({
        id: `way2/${p}`, phase: 'blame', title: say('calc.way2-letter.title', { place: p + 1, letter: name(id) }),
        explain: say(`calc.way2-letter.explain.${join ? 'join' : 'average'}`, { from: p * size + 1, to: (p + 1) * size, read: n }),
        numbers: `\\text{Way 2}(${tex(abc[id])}) = ${vector(way2[p])}`,
        result: numbered(way2[p]), letter: id, refs: [{ table: 'clue', row: id, cols: range(size) }],
        children: way2[p].map((value, d): Step => ({
          id: `way2/${p}/${d}`, phase: 'blame', title: say('calc.way2-number.title', { letter: name(id), number: d + 1 }),
          explain: say(`calc.way2-number.explain.${join ? 'join' : 'average'}`, { from: p * size + d + 1, number: d + 1, read: n }),
          numbers: join ? `\\text{pool blame}_{${p * size + d + 1}} = ${num(value)}` : `${br(poolBlame[d])} \\div ${n} = ${num(value)}`,
          result: [{ label: `number ${d + 1}`, value }], letter: id,
          refs: [{ table: 'blame', cols: [join ? p * size + d : d] }, { table: 'clue', row: id, cols: [d] }],
        })),
      })),
    },
  ]
  if (one)
    blameChildren.push({
      id: 'blame/both', phase: 'blame', title: say('calc.both.title'),
      explain: say('calc.both.explain'),
      formula: '\\text{card blame} = \\text{Way 1} + \\text{Way 2}',
      children: order.map((j): Step => {
        const times = ids.filter((id) => id === j).length
        return {
          id: `both/${key(j)}`, phase: 'blame', title: say('calc.both-letter.title', { letter: name(j) }),
          explain: say(`calc.both-letter.explain.${times ? 'in' : 'out'}`, { letter: name(j) }),
          formula: '\\text{card blame}_i = \\text{Way 1}_i + \\text{Way 2}_i',
          numbers: `\\begin{aligned} ${clueBlame[j]
            .map((value, d) => `\\text{number ${d + 1}} &: ${br(way1[j][d])} + ${br(value - way1[j][d])} = ${num(value)}`)
            .join(' \\\\ ')} \\end{aligned}`,
          result: numbered(clueBlame[j]), letter: j,
          refs: [{ table: 'blame', row: j, cols: range(size) }, { table: 'clue', row: j, cols: range(size) }],
        }
      }),
    })
  steps.push({
    id: 'blame', phase: 'blame', title: say('calc.blame.title'),
    explain: say('calc.blame.explain'),
    children: blameChildren,
  })

  return { steps, clue, ids, r, y, loss, clueBlame, answerBlame: one ? null : way1, inClue }
}

function trace(model: Model, clue: string, answer?: string): Step[] {
  const t = build(model, clue, answer || undefined)
  if (!t.clueBlame) return t.steps
  const { name, say, unit } = words(model)
  const y = t.y
  const updates = updateSteps(model, t.clueBlame, t.answerBlame, t.inClue!)
  const next = (blame: number[][], cards: number[][]) => cards.map((card, j) => card.map((x, d) => x - model.step * blame[j][d]))
  const after = run(
    { ...model, clue: next(t.clueBlame, model.clue), answer: model.answer ? next(t.answerBlame!, model.answer) : null },
    t.ids
  )
  const newLoss = lossOf(after, y)
  updates.push({
    id: 'update/check', phase: 'update', title: say('calc.check.title'),
    explain: say('calc.check.explain', { letter: name(y), before: (100 * t.r.shares[y]).toFixed(1), after: (100 * after.shares[y]).toFixed(1) }),
    formula: `\\text{loss} = -\\ln(\\text{share of the right ${unit}})`,
    numbers: `\\begin{aligned} \\text{share} &: ${percent(t.r.shares[y])} \\rightarrow ${percent(after.shares[y])} \\\\ \\text{loss} &: ${num(t.loss)} \\rightarrow ${num(newLoss)} \\end{aligned}`,
    result: [{ label: `new share of ${name(y)}`, value: after.shares[y] }, { label: 'new loss', value: newLoss }],
    letter: y,
  })
  return t.steps.concat({
    id: 'update', phase: 'update', title: say('calc.update.title'),
    explain: say('calc.update.explain'),
    formula: CHANGE_RULE,
    numbers: `\\text{step size} = ${num(model.step)}`,
    children: updates,
  })
}

/** One whole training round, explained: every fixed question, then the average blame, then one update.
 *  For models with a small list of `questions` (the worksheets). */
export function traceQuestions(model: Model): Step[] {
  const questions = model.questions
  if (!questions || questions.length > LIMITS.traced)
    throw new Error(`This needs a model with 1 to ${LIMITS.traced} practice questions.`)
  const { one, letters, name, key, say } = words(model)
  const prefix = (s: Step, p: string): Step => ({ ...s, id: p + s.id, children: s.children?.map((c) => prefix(c, p)) })
  const show = (s: string) => s.replace(/ /g, '␣').replace(/\n/g, '↵')
  const traced = questions.map((q) => build(model, q.clue, q.answer))
  const count = questions.length
  const size = model.clue[0].length

  const steps = traced.map((t, k): Step => ({
    id: `q/${k}`, phase: 'loss', title: say('calc.question.title', { number: k + 1, clue: written(model, t.clue, show), answer: written(model, questions[k].answer, show) }),
    explain: say('calc.question.explain'),
    result: [{ label: 'loss', value: t.loss }], letter: t.y,
    children: t.steps.map((s) => prefix(s, `q/${k}/`)),
  }))

  const loss = traced.reduce((sum, t) => sum + t.loss, 0) / count
  steps.push({
    id: 'batch/loss', phase: 'loss', title: say('calc.average-loss.title'),
    explain: say('calc.average-loss.explain', { questions: count }),
    numbers: longSum('\\text{average loss}', traced.map((t) => num(t.loss)), num(loss), 4, count),
    result: [{ label: 'average loss', value: loss }],
  })

  const average = (pick: (t: ReturnType<typeof build>) => number[][], width: number) =>
    letters.map((_, j) => range(width).map((d) => traced.reduce((sum, t) => sum + pick(t)[j][d], 0) / count))
  const clueBlame = average((t) => t.clueBlame!, size)
  const answerBlame = one ? null : average((t) => t.answerBlame!, model.answer![0].length)
  const inClue: number[] = []
  traced.forEach((t) => t.ids.forEach((id) => inClue.indexOf(id) < 0 && inClue.push(id)))

  const averaged = (id: string, title: string, table: 'clue' | 'answer', result: number[][], pick: (t: ReturnType<typeof build>) => number[][]): Step => ({
    id, phase: 'blame', title,
    explain: say('calc.average.explain', { questions: count }),
    children: letters.map((_, j): Step => ({
      id: `${id}/${key(j)}`, phase: 'blame', title: say('calc.average-letter.title', { title, letter: name(j) }), letter: j,
      explain: say('calc.average-letter.explain'),
      numbers: `\\begin{aligned} ${result[j]
        .map((value, d) => `\\text{number ${d + 1}} &: ( ${traced.map((t) => br(pick(t)[j][d])).join(' + ')} ) \\div ${count} = ${num(value)}`)
        .join(' \\\\ ')} \\end{aligned}`,
      result: numbered(result[j]),
      refs: [{ table: 'blame', row: j }, { table, row: j, cols: range(result[j].length) }],
    })),
  })
  const averages = [averaged('batch/clue', say(one ? 'calc.average-cards.title' : 'calc.average-clues.title'), 'clue', clueBlame, (t) => t.clueBlame!)]
  if (!one) averages.push(averaged('batch/answer', say('calc.average-answers.title'), 'answer', answerBlame!, (t) => t.answerBlame!))
  steps.push({
    id: 'batch/blame', phase: 'blame', title: say('calc.average-blame.title'),
    explain: say('calc.average-blame.explain'),
    formula: '\\text{average blame} = \\dfrac{\\text{blame from question 1} + \\text{blame from question 2} + \\dots}{\\text{number of questions}}',
    children: averages,
  })

  const updates = updateSteps(model, clueBlame, answerBlame, inClue)
  const next = trainRound(model).model
  const after = evaluate(next)
  updates.push({
    id: 'update/check', phase: 'update', title: say('calc.check.title'),
    explain: say('calc.check-round.explain'),
    numbers: `\\text{average loss}: ${num(loss)} \\rightarrow ${num(after.loss)}`,
    result: questions
      .map((q) => ({
        label: `new share of ${letterName(q.answer)}`,
        value: run(next, idsOf(next, q.clue)).shares[next.alphabet.indexOf(q.answer)],
      }))
      .concat({ label: 'new average loss', value: after.loss }),
  })
  steps.push({
    id: 'update', phase: 'update', title: say('calc.update-round.title'),
    explain: say('calc.update-round.explain'),
    formula: '\\text{new} = \\text{old} - \\text{step size} \\times \\text{average blame}',
    numbers: `\\text{step size} = ${num(model.step)}`,
    children: updates,
  })
  return steps
}

export const engine: Engine = { forward, trace, trainRound, validate }
