'use client'

// One round of training a card machine, step by step: the question, the guess, how wrong, the blame back, the
// change, and the guess again.

import { engine } from '@/lib/engine'
import { br, CardSetName, CardShow, fmt } from '@/lib/train-show'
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
      head={['letter', 'right letter', 'before', 'after']}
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
  const say = wording(defaults, show.before.wording, {
    card: one ? 'card' : 'clue card', answerCard: one ? 'card' : 'answer card', read: n, count: letters.length, times: q.times,
    total: show.total, different: many, step: show.before.step,
  })
  const how = join ? 'join' : 'average'

  /** play shows the first few of a row of sums */
  const few = (n: number) => Math.min(3, n)

  return [
    {
      key: 'question',
      title: say('train.question.title'),
      say: say(`train.question.say${show.total === 1 ? '.one' : many === show.total ? '.each' : ''}`),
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
            <div className={`${css.tile} ${css.tileRight}`} style={{ ['--i' as string]: n }}><b>?</b><span>answer</span></div>
          </div>
          <p className={css.note}>{say(`train.question.answer${q.times > 1 ? '.many' : ''}`, { right: right.map((j) => (q.times > 1 ? `${mark(letters[j])} ${q.want[j]} ${q.want[j] === 1 ? 'time' : 'times'}` : mark(letters[j]))).join(', ') })}</p>
        </>
      ),
    },
    {
      key: 'cards',
      title: say(`train.cards.title.${how}`),
      wait: few(q.pool.length) * TURN,
      say: say(`train.cards.say.${how}`),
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
      title: say('train.scores.title'),
      say: say('train.scores.say'),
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
      title: say('train.shares.title'),
      wait: 3 * TURN,
      say: say('train.shares.say'),
      body: (
        <>
          <Each label="letter" items={ofLetters} start={right[0]} tour={3}>{(j) => <CalcView calc={show.share(g, j)} />}</Each>
          <Shares tokens={letters} scores={q.scores} shares={q.shares} guess={q.guess} answer={right[0]} openPower={(j) => open(show.share(g, j))} openShare={(j) => open(show.share(g, j))} openTotal={() => open(show.shareTotal(g))} />
        </>
      ),
    },
    {
      key: 'loss',
      title: say('train.loss.title'),
      say: say('train.loss.say'),
      body: (
        <>
          <CalcView calc={show.questionLoss(g)} />
          {q.times > 1 && <p className={css.lossLine}>{say('train.loss.many', { loss: fmt(q.loss) })} <b>{num(q.loss / q.times, 4)}</b>.</p>}
          <p className={css.lossLine}>The average loss over all {show.total} questions is <b>{num(show.loss, 4)}</b>. The biggest share was right for <b>{show.right}</b> of them.</p>
        </>
      ),
    },
    {
      key: 'letter-blame',
      title: say('train.blame.title'),
      wait: 3 * TURN,
      say: say('train.blame.say'),
      body: (
        <>
          {q.times > 1 && <p className={css.note}>{say('train.blame.many')}</p>}
          <Each label="letter" items={ofLetters} start={right[0]} tour={3}>{(j) => <CalcView calc={show.letterBlame(g, j)} />}</Each>
          <p className={css.note}>{say('train.blame.sign')}</p>
          <Small
            label="Blame of every letter"
            head={q.times > 1 ? ['letter', 'right: share − 1', 'not right: share − 0', '= blame, added'] : ['letter', 'share it got', '− share it should have got', '= blame']}
            rows={letters.map((ch, j) => {
              const not = q.times - q.want[j]
              return {
                name: mark(ch), strong: q.want[j] > 0,
                cells: q.times > 1
                  ? [q.want[j] > 0 && `${q.want[j]} × ${br(q.shares[j] - 1)}`, not > 0 && `${not} × ${fmt(q.shares[j])}`, fmt(q.blame[j])]
                  : [fmt(q.shares[j]), q.want[j], fmt(q.blame[j])],
              }
            })}
          />
        </>
      ),
    },
    {
      key: 'way1',
      title: say(`train.way1.title${one ? '.one' : ''}`),
      wait: few(width) * TURN,
      say: say('train.way1.say'),
      body: (
        <>
        {q.times > 1 && <p className={css.note}>{say('train.way1.many')}</p>}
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
        </>
      ),
    },
    {
      key: 'way2',
      title: say(`train.way2.title${one ? '.one' : ''}`),
      wait: few(width) * TURN,
      say: say('train.way2.say'),
      body: (
        <>
          <Each label="pool number" items={places(width)} tour={3}>{(d) => <CalcView calc={show.poolBlame(g, d)} />}</Each>
          <Numbers title={say('train.way2.pool')} rows={[{ name: 'pool', said: 'pool blame', values: q.poolBlame, open: (d) => open(show.poolBlame(g, d)) }]} />
          <p className={css.note}>{say(`train.way2.${how}`)}</p>
          <Numbers rows={Array.from(new Set(q.ids)).map((id) => ({
            name: mark(letters[id]), said: `Way 2, blame on the card of ${spoken(letters[id])}`,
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
      title: say('train.average.title'),
      wait: 2 * TURN,
      say: say(`train.average.say${show.total === 1 ? '.one' : ''}`),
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
      title: say('train.change.title'),
      say: say('train.change.say'),
      body: (
        <>
          <WeightChoice show={show} picks={picks} />
          <CalcView calc={show.change(set, row, col)} />
          <Numbers
            title={`${show.setName(set)} of ${spoken(letters[row])}: the whole card`}
            rows={[
              { name: 'old number', said: 'old number', values: show.table(show.before, set)[row] },
              { name: 'average blame', said: 'average blame', values: places(show.table(show.before, set)[0].length).map((_, d) => show.weightBlame(set, row, d)), open: (d) => open(show.average(set, row, d, g)) },
              { name: 'new number', said: 'new number', values: show.table(show.after, set)[row], strong: true, open: (d) => open(show.change(set, row, d)) },
            ]}
          />
        </>
      ),
    },
    {
      key: 'again',
      title: say('train.again.title'),
      say: say('train.again.say'),
      body: (
        <>
          <p className={css.note}>The clue “{show.nameOf(g)}”, and the right letter {right.map((j) => mark(letters[j])).join(' or ')}</p>
          <BeforeAfter show={show} g={g} />
          <p className={css.lossLine}>
            Loss for this question: <b>{num(q.loss / q.times, 4)}</b> → <b>{num(lossAfter(show, g), 4)}</b>
            {lossAfter(show, g) > q.loss / q.times && `. ${say('train.again.worse')}`}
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

