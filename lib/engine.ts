// The maths of the card machines, with every step written out: guessing, explaining and training. It gives
// the same numbers as the articles' Python (checked by tests/articles.mjs).

import { cardMachine, reader } from './recipe'
import type { Engine, Forward, Model, Step, Value } from './types'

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

/** "c" -> 'c', " " -> space, "\n" -> new line. For titles and labels. */
export function letterName(ch: string): string {
  if (ch === ' ') return 'space'
  if (ch === '\n') return 'new line'
  return `'${ch}'`
}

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

function makePool(model: Model, ids: number[]): number[] {
  const pool: number[] = []
  if (model.pooling === 'join') {
    for (let p = 0; p < ids.length; p++) {
      const card = model.clue[ids[p]]
      for (let d = 0; d < card.length; d++) pool.push(card[d])
    }
  } else {
    for (let d = 0; d < model.clue[0].length; d++) {
      let sum = 0
      for (let p = 0; p < ids.length; p++) sum += model.clue[ids[p]][d]
      pool.push(sum / ids.length)
    }
  }
  return pool
}

function dot(a: number[], b: number[]): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i]
  return sum
}

function run(model: Model, ids: number[]) {
  // the sums, and their order, come from this machine's recipe
  const machine = reader(cardMachine(model))
  const step = ids.map((id) => machine.read(id))[ids.length - 1]
  const pool = Array.from(step.last)
  const scores = Array.from(step.scores)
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
function lossOf(r: ReturnType<typeof run>, y: number): number {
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

function trainRound(model: Model) {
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
  })

  if (!total) throw new Error('There is nothing to practise on: the model needs text or questions.')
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

function words(model: Model) {
  const abc = model.alphabet
  const one = !model.answer
  return {
    abc,
    one,
    letters: abc.split(''),
    name: (j: number) => letterName(abc[j]),
    key: (j: number) => (abc[j] === ' ' ? 'space' : abc[j] === '\n' ? 'newline' : abc[j]),
    clueCard: one ? 'card' : 'clue card',
    answerCard: one ? 'card' : 'answer card',
    answerWord: one ? 'card' : 'answer\\ card',
    answerTable: (one ? 'clue' : 'answer') as 'clue' | 'answer',
    perLetter: (values: number[]): Value[] => values.map((value, j) => ({ label: letterName(abc[j]), value })),
  }
}

/** The update steps, from the blame on every card (for one-card models all of it is in clueBlame). */
function updateSteps(model: Model, clueBlame: number[][], answerBlame: number[][] | null, inClue: number[]): Step[] {
  const { one, letters, name, key } = words(model)
  const step = model.step
  const changeCard = (id: string, title: string, table: 'clue' | 'answer', j: number, old: number[], b: number[]): Step => {
    const next = old.map((x, d) => x - step * b[d])
    return {
      id, phase: 'update', title, letter: j,
      explain: 'Every number moves a little, against its blame.',
      formula: '\\text{new} = \\text{old} - \\text{step size} \\times \\text{blame}',
      result: numbered(next),
      refs: [{ table, row: j, cols: range(old.length) }],
      children: next.map((value, d): Step => ({
        id: `${id}/${d}`, phase: 'update', title: `${title}, number ${d + 1}`,
        explain: b[d] > 0 ? 'The blame is above 0, so the number goes down.' : b[d] < 0 ? 'The blame is below 0, so the number goes up.' : 'There is no blame, so the number stays.',
        formula: '\\text{new} = \\text{old} - \\text{step size} \\times \\text{blame}',
        numbers: `${br(old[d])} - ${num(step)} \\times ${br(b[d])} = ${num(value)}`,
        result: [{ label: `number ${d + 1}`, value }], letter: j,
        refs: [{ table, row: j, cols: [d] }, { table: 'blame', row: j, cols: [d] }],
      })),
    }
  }
  if (one)
    return [{
      id: 'update/card', phase: 'update', title: 'Change the cards',
      explain: 'Every card with blame changes.',
      children: letters.map((_, j) => changeCard(`update/card/${key(j)}`, `Card of ${name(j)}`, 'clue', j, model.clue[j], clueBlame[j])),
    }]
  return [
    {
      id: 'update/answer', phase: 'update', title: 'Change the answer cards',
      explain: 'Every letter was scored, so every answer card changes.',
      children: letters.map((_, j) => changeCard(`update/answer/${key(j)}`, `Answer card of ${name(j)}`, 'answer', j, model.answer![j], answerBlame![j])),
    },
    {
      id: 'update/clue', phase: 'update', title: 'Change the clue cards',
      explain: 'Only the letters in a clue have blame on their clue cards. The other clue cards stay the same.',
      // The ids count places in this list, so they do not depend on which letters were typed.
      children: inClue.map((j, k) => changeCard(`update/clue/${k}`, `Clue card of ${name(j)}`, 'clue', j, model.clue[j], clueBlame[j])),
    },
  ]
}

function build(model: Model, typed: string, answer?: string) {
  const { clue, filler } = prepareClue(model, typed)
  const ids = idsOf(model, clue)
  const r = run(model, ids)
  const { abc, one, letters, name, key, clueCard, answerCard, answerWord, answerTable, perLetter } = words(model)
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
  const summary = (id: string, phase: Step['phase'], title: string, explain: string, result: Value[], refs?: Ref[]): Step =>
    ({ id, phase, title, explain, result, refs })
  const best = range(abc.length)
    .sort((a, b) => r.shares[b] - r.shares[a] || a - b)
    .slice(0, 5)
    .map((j) => ({ label: name(j), value: r.shares[j] }))
  const steps: Step[] = []

  // IDs
  steps.push({
    id: 'ids', phase: 'ids', title: 'Turn the letters into IDs',
    explain: filler
      ? `The computer works with numbers. Every letter has an ID. The clue was short, so ${filler} filler ${filler === 1 ? 'space was' : 'spaces were'} added in front.`
      : 'The computer works with numbers. Every letter has an ID: its place in the list of letters, starting at 0.',
    formula: '\\text{ID} = \\text{place of the letter in the list, counting from } 0',
    result: ids.map((id) => ({ label: name(id), value: id })),
    children: ids.map((id, p): Step => ({
      id: `ids/${p}`, phase: 'ids', title: `ID of letter ${p + 1}: ${name(id)}${isFiller(p) ? ' (filler)' : ''}`,
      explain: isFiller(p) ? 'This space was not typed. It fills an empty place.' : `${name(id)} is at place ${id} in the list, so its ID is ${id}.`,
      numbers: `\\text{ID}(${tex(abc[id])}) = ${id}`,
      result: [{ label: name(id), value: id }], letter: id,
    })),
  })

  // cards
  steps.push({
    id: 'cards', phase: 'cards', title: `Take the ${clueCard}s`,
    explain: `Every letter has a ${clueCard} with ${size} ${size === 1 ? 'number' : 'numbers'} on it. We take the ${clueCard} of every letter in the clue.`,
    formula: `\\text{${clueCard} of a letter} = \\text{row number ID of the table}`,
    refs: ids.map((id): Ref => ({ table: 'clue', row: id, cols: range(size) })),
    children: ids.map((id, p): Step => ({
      id: `cards/${p}`, phase: 'cards', title: `${one ? 'Card' : 'Clue card'} of letter ${p + 1}: ${name(id)}${isFiller(p) ? ' (filler)' : ''}`,
      explain: `The ID ${id} tells us which card to take.`,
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
        id: `pool/${d}`, phase: 'pool', title: `Pool number ${d + 1}`,
        explain: `This is number ${at + 1} on the ${clueCard} of letter ${p + 1}, ${name(ids[p])}. We copy it.`,
        formula: `\\text{pool}_{${d + 1}} = \\text{number ${at + 1} on the card of letter ${p + 1}}`,
        numbers: `\\text{pool}_{${d + 1}} = ${num(value)}`,
        result: [{ label: `pool ${d + 1}`, value }], letter: ids[p],
        refs: [{ table: 'clue', row: ids[p], cols: [at] }, { table: 'pool', cols: [d] }],
      }
    }
    return {
      id: `pool/${d}`, phase: 'pool', title: `Pool number ${d + 1}`,
      explain: `Take number ${d + 1} from every ${clueCard} of the clue, add them, and divide by ${n}.`,
      formula: `\\text{pool}_{${d + 1}} = \\dfrac{\\text{sum of number ${d + 1} on the ${n} cards}}{${n}}`,
      numbers: longSum(`\\text{pool}_{${d + 1}}`, ids.map((id) => br(model.clue[id][d])), num(value), 4, n),
      result: [{ label: `pool ${d + 1}`, value }],
      refs: ids.map((id): Ref => ({ table: 'clue', row: id, cols: [d] })).concat({ table: 'pool', cols: [d] }),
    }
  })
  if (width > 8) poolSteps.unshift(summary('pool/all', 'pool', `All ${width} pool numbers`, 'The whole pool at a glance.', numbered(r.pool), poolRefs))
  steps.push({
    id: 'pool', phase: 'pool', title: 'Make the pool',
    explain: join
      ? `We put the cards next to each other, first letter first. The pool has ${n} × ${size} = ${width} numbers, and it keeps the order of the letters.`
      : `We average the cards, number by number. The pool has ${width} numbers. The order of the letters is lost.`,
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
      id: `score/${key(j)}/${d}`, phase: 'scores', title: `Score of ${name(j)}: multiply number ${d + 1}`,
      explain: `Number ${d + 1} on the ${answerCard} of ${name(j)}, times pool number ${d + 1}.`,
      formula: `\\text{${answerWord}}_{${d + 1}} \\times \\text{pool}_{${d + 1}}`,
      numbers: `${br(card[d])} \\times ${br(r.pool[d])} = ${num(value)}`,
      result: [{ label: `product ${d + 1}`, value }], letter: j,
      refs: [{ table: answerTable, row: j, cols: [d] }, { table: 'pool', cols: [d] }],
    }))
    multiply.push({
      id: `score/${key(j)}/sum`, phase: 'scores', title: `Score of ${name(j)}: add the results`,
      explain: `Add all ${width} results. This is the score.`,
      numbers: longSum('\\text{score}', products.map(br), num(r.scores[j])),
      result: [{ label: `score of ${name(j)}`, value: r.scores[j] }], letter: j,
      refs: [{ table: 'score', row: j }],
    })
    return {
      id: `score/${key(j)}`, phase: 'scores', title: `Score of ${name(j)}`,
      explain: `A big score means the machine thinks ${name(j)} fits well after this clue.`,
      formula: `\\text{score} = ${pattern(`\\text{${answerWord}}`, '\\text{pool}', width)}`,
      numbers: longSum(`\\text{score}(${tex(abc[j])})`, card.map((w, d) => `${br(w)} \\times ${br(r.pool[d])}`), num(r.scores[j]), 2),
      result: [{ label: `score of ${name(j)}`, value: r.scores[j] }], letter: j, refs, children: multiply,
    }
  })
  steps.push({
    id: 'scores', phase: 'scores', title: 'Give every letter a score',
    explain: `Every letter has ${one ? 'a card' : 'an answer card'}. We multiply it with the pool, number by number, and add the results.`,
    formula: `\\text{score} = ${pattern(`\\text{${answerWord}}`, '\\text{pool}', width)}`,
    result: perLetter(r.scores),
    children: [summary('scores/all', 'scores', `All ${abc.length} scores`, 'Every score at a glance. The next steps work them out one by one.', perLetter(r.scores))].concat(scoreSteps),
  })

  // shares
  // For big scores we show the version that takes the biggest score away, as the computer does.
  const shifted = r.top > 20
  const scale = shifted ? 1 : Math.exp(r.top)
  const e = r.e.map((x) => x * scale)
  const total = r.total * scale
  const eName = shifted ? 'e^{\\text{score} - \\text{biggest score}}' : 'e^{\\text{score}}'
  const power = (j: number) => (shifted ? `${num(r.scores[j])} - ${br(r.top)}` : num(r.scores[j]))
  const shiftNote = shifted ? ' The scores are big, so we first take the biggest score away from each one. This keeps the numbers small. The shares stay the same.' : ''
  steps.push({
    id: 'shares', phase: 'shares', title: 'Turn the scores into shares',
    explain: `A share tells how likely a letter is. All the shares together make 1, which is 100%.${shiftNote}`,
    formula: `\\text{share} = \\dfrac{${eName}}{\\text{total of all } ${eName}}`,
    result: perLetter(r.shares),
    children: [
      {
        id: 'shares/exp', phase: 'shares', title: 'Raise e to every score',
        explain: `e is a fixed number, about 2.718. e to the power of a number is always above 0.${shiftNote}`,
        formula: eName, result: perLetter(e),
        children: [summary('exp/all', 'shares', 'All the results', 'Every result at a glance.', perLetter(e))].concat(order.map((j): Step => ({
          id: `exp/${key(j)}`, phase: 'shares', title: `e to the score of ${name(j)}`,
          explain: `Use the score of ${name(j)} as the power of e.`,
          formula: eName, numbers: `e^{${power(j)}} = ${num(e[j])}`,
          result: [{ label: name(j), value: e[j] }], letter: j, refs: [{ table: 'score', row: j }],
        }))),
      },
      {
        id: 'shares/total', phase: 'shares', title: 'Add them to get the total',
        explain: `Add the ${abc.length} numbers from the step before.`,
        numbers: longSum('\\text{total}', e.map(num), num(total)),
        result: [{ label: 'total', value: total }],
      },
      {
        id: 'shares/each', phase: 'shares', title: 'Divide each one by the total',
        explain: 'This gives the share of every letter.',
        formula: `\\text{share} = ${eName} \\div \\text{total}`, result: perLetter(r.shares),
        children: [summary('share/all', 'shares', `All ${abc.length} shares`, 'Every share at a glance.', perLetter(r.shares))].concat(order.map((j): Step => ({
          id: `share/${key(j)}`, phase: 'shares', title: `Share of ${name(j)}`,
          explain: `The share of ${name(j)} is its part of the total.`,
          formula: `\\text{share} = ${eName} \\div \\text{total}`,
          numbers: `${num(e[j])} \\div ${num(total)} = ${num(r.shares[j])} = ${percent(r.shares[j])}`,
          result: [{ label: name(j), value: r.shares[j] }], letter: j, refs: [{ table: 'share', row: j }],
        }))),
      },
    ],
  })

  // guess
  steps.push({
    id: 'guess', phase: 'guess', title: `The guess: ${name(g)}`,
    explain: `${name(g)} has the biggest share, so it is the guess for the next letter.`,
    formula: '\\text{guess} = \\text{the letter with the biggest share}',
    numbers: `\\text{guess} = ${tex(abc[g])} \\quad (${percent(r.shares[g])})`,
    result: best, letter: g, refs: [{ table: 'share', row: g }],
  })

  if (y < 0) return { steps, clue, ids, r, y, loss: 0, clueBlame: null, answerBlame: null }

  // loss
  const loss = lossOf(r, y)
  steps.push({
    id: 'loss', phase: 'loss', title: 'The loss: how wrong was the guess?',
    explain: `The right letter is ${name(y)}. We only look at its share. A small share gives a big loss.`,
    formula: '\\text{loss} = -\\ln(\\text{share of the right letter})',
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
      id: `poolblame/${d}/${key(j)}`, phase: 'blame', title: `Pool number ${d + 1}: the part from ${name(j)}`,
      explain: `The blame of ${name(j)} times number ${d + 1} on its ${answerCard}.`,
      numbers: `${br(blame[j])} \\times ${br(cards[j][d])} = ${num(part(j))}`,
      result: [{ label: name(j), value: part(j) }], letter: j,
      refs: [{ table: 'blame', row: j }, { table: answerTable, row: j, cols: [d] }],
    }))
    parts.push({
      id: `poolblame/${d}/sum`, phase: 'blame', title: `Pool number ${d + 1}: add the parts`,
      explain: `Add the ${abc.length} parts.`,
      numbers: longSum(`\\text{pool blame}_{${d + 1}}`, letters.map((_, j) => br(part(j))), num(value)),
      result: [{ label: `pool blame ${d + 1}`, value }], refs: [{ table: 'blame', cols: [d] }],
    })
    return {
      id: `poolblame/${d}`, phase: 'blame', title: `Blame of pool number ${d + 1}`,
      explain: `Every letter sends a part: its blame times number ${d + 1} on its card. Then we add.`,
      numbers: longSum(`\\text{pool blame}_{${d + 1}}`, letters.map((_, j) => `${br(blame[j])} \\times ${br(cards[j][d])}`), num(value), 2),
      result: [{ label: `pool blame ${d + 1}`, value }], refs: [{ table: 'blame', cols: [d] }], children: parts,
    }
  })
  if (width > 8) poolBlameSteps.unshift(summary('poolblame/all', 'blame', `All ${width} pool blame numbers`, 'The blame of the whole pool at a glance.', numbered(poolBlame)))

  const blameChildren: Step[] = [
    {
      id: 'blame/letters', phase: 'blame', title: 'Blame of every letter',
      explain: 'Blame is share minus what the share should be. The right letter should have 1. All other letters should have 0.',
      formula: '\\text{blame} = \\text{share} - \\text{should have}',
      result: perLetter(blame),
      children: [summary('blame/letter/all', 'blame', 'All the blame numbers', 'The blame of every letter at a glance.', perLetter(blame))].concat(order.map((j): Step => ({
        id: `blame/letter/${key(j)}`, phase: 'blame', title: `Blame of ${name(j)}`,
        explain: j === y
          ? `${name(j)} is the right letter, so it should have 1. Its blame is below 0: its score should go up.`
          : `${name(j)} is not the right letter, so it should have 0. Its blame is its share: its score should go down.`,
        formula: '\\text{blame} = \\text{share} - \\text{should have}',
        numbers: `${num(r.shares[j])} - ${j === y ? 1 : 0} = ${num(blame[j])}`,
        result: [{ label: name(j), value: blame[j] }], letter: j,
        refs: [{ table: 'share', row: j }, { table: 'blame', row: j }],
      }))),
    },
    {
      id: 'blame/way1', phase: 'blame', title: `Way 1: blame for the ${answerCard}s`,
      explain: `Each ${answerCard} was used to score its own letter. Its blame is the blame of the letter times the pool.`,
      formula: '\\text{Way 1}_i = \\text{blame of the letter} \\times \\text{pool}_i',
      children: [summary('way1/all', 'blame', `Way 1 for all ${abc.length} letters`, 'Open a letter to see its numbers. The guess comes first.', perLetter(blame))].concat(order.map((j): Step => ({
        id: `way1/${key(j)}`, phase: 'blame', title: `Way 1 for ${name(j)}`,
        explain: `Multiply the blame of ${name(j)} with every pool number.`,
        formula: '\\text{Way 1}_i = \\text{blame} \\times \\text{pool}_i',
        numbers: `\\begin{aligned} \\text{Way 1}(${tex(abc[j])}) &= ${br(blame[j])} \\times ${vector(r.pool)} \\\\ &= ${vector(way1[j])} \\end{aligned}`,
        result: numbered(way1[j]), letter: j,
        refs: [{ table: 'blame', row: j }, { table: 'pool', cols: range(width) }, { table: answerTable, row: j, cols: range(width) }],
        children: way1[j].map((value, d): Step => ({
          id: `way1/${key(j)}/${d}`, phase: 'blame', title: `Way 1 for ${name(j)}, number ${d + 1}`,
          explain: `The blame of ${name(j)} times pool number ${d + 1}.`,
          numbers: `${br(blame[j])} \\times ${br(r.pool[d])} = ${num(value)}`,
          result: [{ label: `number ${d + 1}`, value }], letter: j,
          refs: [{ table: 'pool', cols: [d] }, { table: answerTable, row: j, cols: [d] }],
        })),
      }))),
    },
    {
      id: 'blame/pool', phase: 'blame', title: 'Blame of the pool',
      explain: `Every letter was scored with the pool, so every letter sends blame back to the pool. We use the ${answerCard}s as they were before any change.`,
      formula: '\\begin{aligned} \\text{pool blame}_i &= \\text{blame}_1 \\times \\text{card}_{1,i} + \\text{blame}_2 \\times \\text{card}_{2,i} \\\\ &\\quad + \\dots \\text{ (one part for every letter)} \\end{aligned}',
      numbers: `\\text{pool blame} = ${vector(poolBlame)}`,
      result: numbered(poolBlame), refs: [{ table: 'blame', cols: range(width) }],
      children: poolBlameSteps,
    },
    {
      id: 'blame/way2', phase: 'blame', title: `Way 2: blame for the ${clueCard}s`,
      explain: join
        ? `Each ${clueCard} filled its own places in the pool. It gets the pool blame of exactly those places.`
        : `Each ${clueCard} was one part of ${n} in the average. It gets the pool blame divided by ${n}.`,
      formula: join
        ? '\\text{Way 2} = \\text{pool blame at the places of this card}'
        : `\\text{Way 2}_i = \\text{pool blame}_i \\div ${n}`,
      children: ids.map((id, p): Step => ({
        id: `way2/${p}`, phase: 'blame', title: `Way 2 for letter ${p + 1}: ${name(id)}`,
        explain: join ? `This card filled pool numbers ${p * size + 1} to ${(p + 1) * size}.` : `Divide the pool blame by ${n}.`,
        numbers: `\\text{Way 2}(${tex(abc[id])}) = ${vector(way2[p])}`,
        result: numbered(way2[p]), letter: id, refs: [{ table: 'clue', row: id, cols: range(size) }],
        children: way2[p].map((value, d): Step => ({
          id: `way2/${p}/${d}`, phase: 'blame', title: `Way 2 for ${name(id)}, number ${d + 1}`,
          explain: join ? `Copy the blame of pool number ${p * size + d + 1}.` : `Pool blame number ${d + 1} divided by ${n}.`,
          numbers: join ? `\\text{pool blame}_{${p * size + d + 1}} = ${num(value)}` : `${br(poolBlame[d])} \\div ${n} = ${num(value)}`,
          result: [{ label: `number ${d + 1}`, value }], letter: id,
          refs: [{ table: 'blame', cols: [join ? p * size + d : d] }, { table: 'clue', row: id, cols: [d] }],
        })),
      })),
    },
  ]
  if (one)
    blameChildren.push({
      id: 'blame/both', phase: 'blame', title: 'One card, two jobs: add both ways',
      explain: 'Here one card does both jobs. So its blame is Way 1 plus Way 2. A letter that is not in the clue only has Way 1. A letter that is twice in the clue gets Way 2 twice.',
      formula: '\\text{card blame} = \\text{Way 1} + \\text{Way 2}',
      children: order.map((j): Step => {
        const times = ids.filter((id) => id === j).length
        return {
          id: `both/${key(j)}`, phase: 'blame', title: `All the blame on the card of ${name(j)}`,
          explain: times ? `${name(j)} is in the clue, so we add Way 1 and Way 2.` : `${name(j)} is not in the clue, so only Way 1 counts.`,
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
    id: 'blame', phase: 'blame', title: 'Blame: which way should each number move?',
    explain: 'We walk backwards from the loss. Blame tells us how each number made the loss bigger or smaller.',
    children: blameChildren,
  })

  return { steps, clue, ids, r, y, loss, clueBlame, answerBlame: one ? null : way1, inClue }
}

function trace(model: Model, clue: string, answer?: string): Step[] {
  const t = build(model, clue, answer || undefined)
  if (!t.clueBlame) return t.steps
  const { name } = words(model)
  const y = t.y
  const updates = updateSteps(model, t.clueBlame, t.answerBlame, t.inClue!)
  const next = (blame: number[][], cards: number[][]) => cards.map((card, j) => card.map((x, d) => x - model.step * blame[j][d]))
  const after = run(
    { ...model, clue: next(t.clueBlame, model.clue), answer: model.answer ? next(t.answerBlame!, model.answer) : null },
    t.ids
  )
  const newLoss = lossOf(after, y)
  updates.push({
    id: 'update/check', phase: 'update', title: 'Guess again with the new numbers',
    explain: `We run the same clue again. The share of ${name(y)} was ${(100 * t.r.shares[y]).toFixed(1)}%. Now it is ${(100 * after.shares[y]).toFixed(1)}%.`,
    formula: '\\text{loss} = -\\ln(\\text{share of the right letter})',
    numbers: `\\begin{aligned} \\text{share} &: ${percent(t.r.shares[y])} \\rightarrow ${percent(after.shares[y])} \\\\ \\text{loss} &: ${num(t.loss)} \\rightarrow ${num(newLoss)} \\end{aligned}`,
    result: [{ label: `new share of ${name(y)}`, value: after.shares[y] }, { label: 'new loss', value: newLoss }],
    letter: y,
  })
  return t.steps.concat({
    id: 'update', phase: 'update', title: 'Change the numbers',
    explain: 'Here we learn from this one question only. A training round uses the average blame of all questions.',
    formula: '\\text{new} = \\text{old} - \\text{step size} \\times \\text{blame}',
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
  const { one, letters, name, key } = words(model)
  const prefix = (s: Step, p: string): Step => ({ ...s, id: p + s.id, children: s.children?.map((c) => prefix(c, p)) })
  const show = (s: string) => s.replace(/ /g, '␣').replace(/\n/g, '↵')
  const traced = questions.map((q) => build(model, q.clue, q.answer))
  const count = questions.length
  const size = model.clue[0].length

  const steps = traced.map((t, k): Step => ({
    id: `q/${k}`, phase: 'loss', title: `Question ${k + 1}: ${show(t.clue)} → ${show(questions[k].answer)}`,
    explain: 'Guess, loss and blame for this question. No card changes yet.',
    result: [{ label: 'loss', value: t.loss }], letter: t.y,
    children: t.steps.map((s) => prefix(s, `q/${k}/`)),
  }))

  const loss = traced.reduce((sum, t) => sum + t.loss, 0) / count
  steps.push({
    id: 'batch/loss', phase: 'loss', title: 'The average loss',
    explain: `Add the loss of every question and divide by ${count}.`,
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
    explain: `For every number: add the blame from every question, then divide by ${count}.`,
    children: letters.map((_, j): Step => ({
      id: `${id}/${key(j)}`, phase: 'blame', title: `${title}: ${name(j)}`, letter: j,
      explain: 'A question that did not use this card gives 0.',
      numbers: `\\begin{aligned} ${result[j]
        .map((value, d) => `\\text{number ${d + 1}} &: ( ${traced.map((t) => br(pick(t)[j][d])).join(' + ')} ) \\div ${count} = ${num(value)}`)
        .join(' \\\\ ')} \\end{aligned}`,
      result: numbered(result[j]),
      refs: [{ table: 'blame', row: j }, { table, row: j, cols: range(result[j].length) }],
    })),
  })
  const averages = [averaged('batch/clue', one ? 'Average blame on the cards' : 'Average blame on the clue cards', 'clue', clueBlame, (t) => t.clueBlame!)]
  if (!one) averages.push(averaged('batch/answer', 'Average blame on the answer cards', 'answer', answerBlame!, (t) => t.answerBlame!))
  steps.push({
    id: 'batch/blame', phase: 'blame', title: 'Average the blame of all questions',
    explain: 'All questions used the same cards. Now we put their blame together.',
    formula: '\\text{average blame} = \\dfrac{\\text{blame from question 1} + \\text{blame from question 2} + \\dots}{\\text{number of questions}}',
    children: averages,
  })

  const updates = updateSteps(model, clueBlame, answerBlame, inClue)
  const next = trainRound(model).model
  const after = evaluate(next)
  updates.push({
    id: 'update/check', phase: 'update', title: 'Guess again with the new numbers',
    explain: 'We ask every question again, with the new cards.',
    numbers: `\\text{average loss}: ${num(loss)} \\rightarrow ${num(after.loss)}`,
    result: questions
      .map((q) => ({
        label: `new share of ${letterName(q.answer)}`,
        value: run(next, idsOf(next, q.clue)).shares[next.alphabet.indexOf(q.answer)],
      }))
      .concat({ label: 'new average loss', value: after.loss }),
  })
  steps.push({
    id: 'update', phase: 'update', title: 'Change the numbers, once',
    explain: 'Every number changes one time, using the average blame.',
    formula: '\\text{new} = \\text{old} - \\text{step size} \\times \\text{average blame}',
    numbers: `\\text{step size} = ${num(model.step)}`,
    children: updates,
  })
  return steps
}

export const engine: Engine = { forward, trace, trainRound, validate }
