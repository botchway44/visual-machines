'use client'

// One round of training a card machine, step by step: the question, the guess, how wrong, the blame back, the
// change, and the guess again.

import { engine } from '@/lib/engine'
import { CardSetName, CardShow, fmt } from '@/lib/train-show'
import { num, percent, show as mark, spoken } from '@/lib/util'
import { wording } from '@/lib/wording'
import defaults from '@/lib/wording/cards.json'
import { Multiply, poolGroups, sweepMs } from './multiply'
import { ScoreFan } from './score-fan'
import { Numbers, Shares } from './parts'
import { CalcView, Choose, Each, places, Small, TURN } from './train-bits'
import type { Part } from './walk'
import css from './lab.module.css'

export type CardPicks = {
  /** which question is followed */
  g: number
  setG: (g: number) => void
  /** which number is followed to its change */
  weight: { set: CardSetName; row: number; col: number }
  setWeight: (w: { set: CardSetName; row: number; col: number }) => void
}

type Props = { show: CardShow; picks: CardPicks; open: (calc: ReturnType<CardShow['pool']>) => void; writes: (model: CardShow['before']) => string }

export function WeightChoice({ show, picks }: { show: CardShow; picks: CardPicks }) {
  const { set, row, col } = picks.weight
  const table = show.table(show.before, set)
  return (
    <div className={css.weightChoice}>
      {!show.one && <Choose label="cards" items={show.sets.map((s) => show.setName(s))} value={show.sets.indexOf(set)} onChange={(i) => picks.setWeight({ set: show.sets[i], row, col: 0 })} />}
      <Choose label="letter" items={show.letters.map(mark)} value={row} onChange={(r) => picks.setWeight({ set, row: r, col })} />
      <Choose label="number" items={places(table[0].length)} value={col} onChange={(d) => picks.setWeight({ set, row, col: d })} />
    </div>
  )
}

/** the shares of the right letters and the biggest, before and after */
export function BeforeAfter({ show, g }: { show: CardShow; g: number }) {
  const q = show.questions[g]
  const now = engine.forward(show.after, q.clue)
  const shown = show.letters.map((_, j) => j).filter((j) => q.want[j] > 0)
  for (const j of show.letters.map((_, j) => j).sort((a, b) => q.shares[b] - q.shares[a]).slice(0, 4)) if (!shown.includes(j)) shown.push(j)
  return (
    <Small
      label="Shares before and after this round"
      head={['letter', 'came next', 'before', 'after']}
      rows={shown.slice(0, 8).map((j) => ({
        name: mark(show.letters[j]),
        strong: q.want[j] > 0,
        cells: [q.want[j] ? `${q.want[j]}×` : '', percent(q.shares[j]), percent(now.shares[j])],
      }))}
    />
  )
}

export function cardTrainParts({ show, picks, open, writes }: Props): Part[] {
  const g = Math.min(picks.g, show.questions.length - 1)
  const q = show.questions[g]
  const { letters, size, join, one } = show
  const n = q.ids.length
  const width = show.answers[0].length
  const names = q.ids.map((id) => mark(letters[id]))
  const right = letters.map((_, j) => j).filter((j) => q.want[j] > 0).sort((a, b) => q.want[b] - q.want[a])
  const many = show.questions.length
  const { set, row, col } = picks.weight
  const ofLetters = letters.map(mark)
  const say = wording(defaults, show.before.wording, {})

  /** play shows the first few of a row of sums */
  const few = (n: number) => Math.min(3, n)

  return [
    {
      key: 'question',
      title: 'One practice question',
      say: many === 1 ? 'There is one question in the practice.' : `A round reads all ${show.total} practice questions. ${many} of them have different letters. We follow one; every other is done the same way.`,
      body: (
        <>
          <div className={css.choose}>
            <span>question</span>
            <button type="button" className={css.btn} aria-label="Question before" onClick={() => picks.setG((g + many - 1) % many)}>‹</button>
            <select className={css.speed} aria-label="Which question" value={g} onChange={(e) => picks.setG(Number(e.target.value))}>
              {show.questions.map((_, i) => <option key={i} value={i}>{i + 1}. “{show.nameOf(i)}”</option>)}
            </select>
            <button type="button" className={css.btn} aria-label="Next question" onClick={() => picks.setG((g + 1) % many)}>›</button>
          </div>
          <div className={css.tiles}>
            {names.map((name, p) => (
              <div key={p} className={css.tile} style={{ ['--i' as string]: p }}><b>{name}</b><span>letter {p + 1}</span></div>
            ))}
            <div className={`${css.tile} ${css.tileRight}`} style={{ ['--i' as string]: n }}><b>?</b><span>came next</span></div>
          </div>
          <p className={css.note}>After these letters the practice had: {right.map((j) => `${mark(letters[j])} ${q.want[j]} ${q.want[j] === 1 ? 'time' : 'times'}`).join(', ')}.</p>
        </>
      ),
    },
    {
      key: 'cards',
      title: join ? 'Look up the cards, join them' : 'Look up the cards, average them',
      wait: few(q.pool.length) * TURN,
      say: join ? 'Each letter brings its card, and the cards are put side by side. That is the pool.' : 'Each letter brings its card, and the cards are averaged, number by number. That is the pool.',
      body: (
        <>
          <Each label="pool number" items={places(q.pool.length)} tour={3}>{(d) => <CalcView calc={show.pool(g, d)} />}</Each>
          <Numbers
            rows={[
              ...q.ids.map((id, p) => ({ name: <>{mark(letters[id])}<small>letter {p + 1}</small></>, said: `card of ${spoken(letters[id])}`, values: show.before.clue[id] })),
              ...(join ? [] : [{ name: 'pool', said: 'pool', values: q.pool, strong: true, open: (d: number) => open(show.pool(g, d)) }]),
            ]}
          />
          {join && <Numbers title="The pool: the cards side by side" rows={[{ name: 'pool', said: 'pool', values: q.pool, strong: true, open: (d) => open(show.pool(g, d)) }]} />}
        </>
      ),
    },
    {
      key: 'scores',
      title: 'Multiply and add: the scores',
      say: 'The pool stays the same, and each letter brings its own card. Multiply number by number, then add: that is the letter’s score. The biggest score is the guess.',
      wait: sweepMs(q.pool.length, letters.length, 600),
      paced: true,
      brief: 9000,
      body: (
        <Multiply
          key={`${g}`}
          tokens={letters}
          groups={poolGroups(names, size, join)}
          pool={q.pool}
          cards={show.answers}
          scores={q.scores}
          shares={q.shares}
          guess={q.guess}
          first={right[0]}
          pace={600}
          unit="letter"
          poolName="Pool number"
          diagram={(j, seen) => <ScoreFan tokens={letters} values={q.pool} cards={show.answers} scores={q.scores} shares={q.shares} say={say} leftTitle="pool" rightTitle="scores" chosen={j} answerCard seen={seen} />}
        />
      ),
    },
    {
      key: 'shares',
      title: 'Scores become shares',
      wait: 3 * TURN,
      say: 'Take e to every score and divide by the total, so that the shares add up to 100%.',
      body: (
        <>
          <Each label="letter" items={ofLetters} start={right[0]} tour={3}>{(j) => <CalcView calc={show.share(g, j)} />}</Each>
          <Shares tokens={letters} scores={q.scores} shares={q.shares} guess={q.guess} answer={right[0]} openPower={(j) => open(show.share(g, j))} openShare={(j) => open(show.share(g, j))} openTotal={() => open(show.shareTotal(g))} />
        </>
      ),
    },
    {
      key: 'loss',
      title: 'How wrong is it?',
      say: 'The smaller the share of the letter that really came next, the bigger the loss.',
      body: (
        <>
          <CalcView calc={show.questionLoss(g)} />
          {q.times > 1 && <p className={css.lossLine}>This question comes {q.times} times in the practice, so that is {fmt(q.loss)} ÷ {q.times} = <b>{num(q.loss / q.times, 4)}</b> each time.</p>}
          <p className={css.lossLine}>Over all {show.total} questions, the average loss this round is <b>{num(show.loss, 4)}</b>. The biggest share was right for <b>{show.right}</b> of them.</p>
        </>
      ),
    },
    {
      key: 'letter-blame',
      title: 'Blame for each letter’s score',
      wait: 3 * TURN,
      say: 'Share times how often the question was asked, less how often the letter came next. Above zero: the score was too high. Below zero: too low.',
      body: (
        <>
          <Each label="letter" items={ofLetters} start={right[0]} tour={3}>{(j) => <CalcView calc={show.letterBlame(g, j)} />}</Each>
          <Small
            label="Blame of every letter"
            head={['letter', 'share', '× times', '− came next', '= blame']}
            rows={letters.map((ch, j) => ({ name: mark(ch), strong: q.want[j] > 0, cells: [fmt(q.shares[j]), q.times, q.want[j], fmt(q.blame[j])] }))}
          />
        </>
      ),
    },
    {
      key: 'way1',
      title: one ? 'Blame for the cards, way 1: as the card that scores' : 'Blame for the answer cards',
      wait: few(width) * TURN,
      say: 'A score came from card number times pool number, so the card gets the letter’s blame times the pool number.',
      body: (
        <Each label="letter" items={ofLetters} start={right[0]}>
          {(j) => (
            <>
              <Numbers rows={[
                { name: 'pool', said: 'pool', values: q.pool },
                { name: <>{mark(letters[j])}<small>blame × pool</small></>, said: `blame on the card of ${spoken(letters[j])}`, values: q.pool.map((v) => q.blame[j] * v), strong: true, open: (d) => open(show.way1(g, j, d)) },
              ]} />
              <Each items={places(width)} tour={3}>{(d) => <CalcView calc={show.way1(g, j, d)} />}</Each>
            </>
          )}
        </Each>
      ),
    },
    {
      key: 'way2',
      title: one ? 'Way 2: as a card in the question' : 'Blame for the clue cards',
      wait: few(width) * TURN,
      say: 'First every letter’s blame is passed to the pool. Then the pool hands it back to the cards that made it.',
      body: (
        <>
          <Each label="pool number" items={places(width)} tour={3}>{(d) => <CalcView calc={show.poolBlame(g, d)} />}</Each>
          <Numbers title="Pool blame" rows={[{ name: 'pool', said: 'pool blame', values: q.poolBlame, open: (d) => open(show.poolBlame(g, d)) }]} />
          <p className={css.note}>{join ? 'The pool is the cards side by side, so each card gets the blame at its own places.' : `The pool is the average of ${n} cards, so each card in the question gets the pool blame divided by ${n}.`}</p>
          <Numbers rows={Array.from(new Set(q.ids)).map((id) => ({
            name: mark(letters[id]), said: `blame on the clue card of ${spoken(letters[id])}`,
            values: places(size).map((_, d) => show.parts(g, 'clue', id, d).way2),
            open: (d: number) => open(show.way2(g, id, d)),
          }))} />
          <Each label="letter" items={Array.from(new Set(q.ids)).map((id) => mark(letters[id]))}>
            {(a) => <Each items={places(size)}>{(d) => <CalcView calc={show.way2(g, Array.from(new Set(q.ids))[a], d)} />}</Each>}
          </Each>
        </>
      ),
    },
    {
      key: 'average',
      title: 'Add up every question',
      wait: 2 * TURN,
      say: `${many === 1 ? 'The question' : `Each of the ${many} different questions`} puts its blame on the cards it used. For every number, add ${many === 1 ? 'it' : 'them'} and divide by ${show.total}. Choose any number.`,
      body: (
        <>
          <WeightChoice show={show} picks={picks} />
          <CalcView calc={show.questionPart(g, set, row, col)} />
          <CalcView calc={show.average(set, row, col, g)} />
        </>
      ),
    },
    {
      key: 'change',
      title: 'Change every number',
      say: `New = old − ${show.before.step} × blame. Every number of every card moves this way.`,
      body: (
        <>
          <WeightChoice show={show} picks={picks} />
          <CalcView calc={show.change(set, row, col)} />
          <Numbers
            title={`${show.setName(set)} of ${spoken(letters[row])}: the whole card`}
            rows={[
              { name: 'old', said: 'old', values: show.table(show.before, set)[row] },
              { name: 'blame', said: 'blame', values: places(show.table(show.before, set)[0].length).map((_, d) => show.weightBlame(set, row, d)), open: (d) => open(show.average(set, row, d, g)) },
              { name: 'new', said: 'new', values: show.table(show.after, set)[row], strong: true, open: (d) => open(show.change(set, row, d)) },
            ]}
          />
        </>
      ),
    },
    {
      key: 'again',
      title: 'The guess again',
      say: 'The same question, with the new numbers.',
      body: (
        <>
          <p className={css.note}>“{show.nameOf(g)}” then {right.map((j) => mark(letters[j])).join(' or ')}</p>
          <BeforeAfter show={show} g={g} />
          <p className={css.lossLine}>
            Loss each time this question is asked: <b>{num(q.loss / q.times, 4)}</b> before, <b>{num(lossAfter(show, g), 4)}</b> after. One change moves the numbers for every question at once, so a single question can get worse.
          </p>
          <p className={css.note}>What it writes now:</p>
          <p className={css.trainSaid}>{writes(show.after)}</p>
        </>
      ),
    },
  ]
}

/** the average loss of one question's answers with the new weights */
export function lossAfter(show: CardShow, g: number) {
  const q = show.questions[g]
  const f = engine.forward(show.after, q.clue)
  return q.want.reduce((sum, times, j) => (times ? sum - times * Math.log(f.shares[j]) : sum), 0) / q.times
}

