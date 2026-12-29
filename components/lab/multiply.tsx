'use client'

// How a letter gets its score: every number of the pool meets the number in the same place on the
// letter's answer card, each pair is multiplied, and the results are added one after another.

import { CardName } from './card-name'
import { ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Dial, PlayContext, SpeedContext, StillContext } from './stage'
import { heat, maxAbs, num, percent, spoken } from '@/lib/util'
import css from './lab.module.css'

/** One row of the pool: the numbers of one clue letter, or the whole pool when it was averaged. */
export type PoolGroup = { from: number; size: number; letter?: string }

type Props = {
  tokens: string[]
  groups: PoolGroup[]
  pool: number[]
  /** the answer card of every letter */
  cards: number[][]
  scores: number[]
  shares: number[]
  guess: number
  unit: string
  /** what a pool number is called when read out */
  poolName: string
  onPool?: (d: number, v: number) => void
  /** left out where the numbers are only to be read */
  onCard?: (j: number, d: number, v: number) => void
  /** which one is multiplied first */
  first?: number
  /** the longest wait between two pairs, in milliseconds */
  pace?: number
  /** a drawing of the same multiplication, for the letter being looked at */
  diagram?: (j: number, seen: ReadonlySet<number>) => ReactNode
}

/** the pool's rows: the numbers of each letter of the clue, or the one average */
export const poolGroups = (letters: string[], size: number, join: boolean): PoolGroup[] =>
  join ? letters.map((letter, p) => ({ from: p * size, size, letter })) : [{ from: 0, size }]

/** a long final list, eight numbers to a row */
export const finalGroups = (length: number): PoolGroup[] =>
  Array.from({ length: Math.ceil(length / 8) }, (_, g) => ({ from: g * 8, size: Math.min(8, length - g * 8) }))

/** how long each pair of the first sum stays, and each of the others after it when training plays */
const pairMs = (n: number, pace = 220) => Math.max(70, Math.min(pace, 5600 / n))
const beatMs = (count: number) => Math.max(350, Math.min(900, 18000 / count))
/** how long training's Play takes to go through all of them, to tell how long a round takes */
export const sweepMs = (n: number, count: number, pace: number) => n * pairMs(n, pace) + 1500 + (count - 1) * beatMs(count) + 2700

/** less movement was asked for: the end state, at once */
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** what the cards are multiplied with: "pool", or "final list" */
const listOf = (p: Props) => p.poolName.replace(/ number$/, '').toLowerCase()

/** One letter's multiplication, all of it on one line: the pool, that letter's answer card under it,
 *  and the results under that. `shown` is how many pairs are done. */
function Pairs({ p, j, shown }: { p: Props; j: number; shown: number }) {
  const card = p.cards[j]
  const poolMax = maxAbs([p.pool])
  const cardMax = maxAbs(p.cards)
  const places = p.pool.map((_, d) => d)
  const starts = new Set(p.groups.map((g) => g.from))
  const cell = (d: number) => ({ 'data-term': `mul:${d}`, 'data-edge': d > 0 && starts.has(d), 'data-now': d === shown - 1 && shown < p.pool.length })
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current!
    const now = el.querySelector<HTMLElement>('tbody td[data-now="true"]')
    // only sideways: scrollIntoView would move the page too
    if (now && el.scrollWidth > el.clientWidth) el.scrollLeft += now.getBoundingClientRect().left - el.getBoundingClientRect().left - el.clientWidth / 2
  }, [shown])
  return (
    <div ref={box} style={{ ['--n' as string]: p.pool.length }} className={`${css.long} ${p.pool.length <= 8 ? css.shortSum : ''}`} tabIndex={0} data-scroll="" role="group" aria-label={`The ${listOf(p)} times the answer card of ${spoken(p.tokens[j])}`}>
      <table>
        <thead>
          <tr>
            <th scope="col"><span className={css.srOnly}>row</span></th>
            {p.groups.map((g) => (
              <th key={g.from} scope="colgroup" colSpan={g.size} data-edge={g.from > 0}>
                {g.letter ? <>from <b><CardName t={g.letter} /></b></> : listOf(p)}
              </th>
            ))}
          </tr>
          <tr className={css.places}>
            <th scope="col"><span className={css.srOnly}>place</span></th>
            {places.map((d) => <th key={d} scope="col" {...cell(d)}>{d + 1}</th>)}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{listOf(p)}</th>
            {places.map((d) => (
              <td key={d} {...cell(d)}>
                <Dial value={p.pool[d]} max={poolMax} label={`${p.poolName} ${d + 1}`} onChange={p.onPool && ((v) => p.onPool!(d, v))} />
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row" className={css.mulTried}>× <b><CardName t={p.tokens[j]} /></b> card</th>
            {places.map((d) => (
              <td key={d} {...cell(d)}>
                <Dial value={card[d]} max={cardMax} label={`Answer card of ${spoken(p.tokens[j])}, number ${d + 1}`} onChange={p.onCard && ((v) => p.onCard!(j, d, v))} />
              </td>
            ))}
          </tr>
          <tr className={css.results}>
            <th scope="row">= result</th>
            {places.map((d) => <td key={d} {...cell(d)}>{d < shown ? <span data-box="" style={{ ['--heat' as string]: heat(p.pool[d] * card[d], maxAbs([p.pool.map((v, i) => v * card[i])])) }}>{num(p.pool[d] * card[d])}</span> : ' '}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/** One pool, tried against the answer card of one letter after another. The first letter goes pair
 *  by pair and then waits, so it can be looked at; the rest follow a letter at a time. */
export function Multiply(p: Props) {
  const n = p.pool.length
  const count = p.tokens.length
  const [speed, setSpeed] = useContext(SpeedContext)
  const [at, setAt] = useState({ j: p.first ?? 0, shown: 0 })
  const [seen, setSeen] = useState<ReadonlySet<number>>(new Set())
  const still = useContext(StillContext)
  const [playing, setPlaying] = useState(!still)
  // false until the first letter has been looked at
  const [running, setRunning] = useState(false)
  const [every, setEvery] = useState(false)
  const [allShares, setAllShares] = useState(false)
  const j = at.j < count ? at.j : 0
  const shown = Math.min(at.shown, n)
  const done = seen.size >= count
  const drawing = useMemo(() => p.diagram?.(j, seen), [p.diagram, j, seen])

  const all = () => new Set(p.tokens.map((_, i) => i))
  const finish = () => { setSeen(all()); setAt({ j: p.guess, shown: n }); setPlaying(false) }
  const look = (i: number) => { setEvery(false); setPlaying(false); setAt({ j: i, shown: n }); setSeen((old) => new Set(old).add(i)) }

  useEffect(() => {
    if (calm()) finish()
  }, [n])

  useEffect(() => {
    if (!playing || every) return
    let wait: number
    let then: () => void
    if (shown < n) {
      wait = pairMs(n, p.pace)
      then = () => setAt({ j, shown: shown + 1 })
    } else if (!seen.has(j)) {
      wait = 0
      then = () => { setSeen((old) => new Set(old).add(j)); if (!running) setPlaying(false) }
    } else {
      const next = p.tokens.findIndex((_, i) => !seen.has(i))
      wait = next < 0 ? 1200 : p.pace === undefined ? 900 : beatMs(count)
      then = next < 0 ? () => { setAt({ j: p.guess, shown: n }); setPlaying(false) } : () => setAt({ j: next, shown: n })
    }
    const t = setTimeout(then, wait / speed)
    return () => clearTimeout(t)
  }, [playing, every, running, j, shown, n, seen, speed, p.tokens, p.guess])

  // the training's own Play: the first is worked out pair by pair, then every other in turn. Where one sum of a
  // step is enough, it goes straight to how all of them came out
  const { mode, brief } = useContext(PlayContext)
  const was = useRef(mode)
  useEffect(() => {
    const before = was.current
    was.current = mode
    // a pause stops where it is, and Play goes on from there
    if (mode === 'paused') setPlaying(false)
    if (mode !== 'on' || every) return
    // Play pressed again when all are done: once more
    if (before === 'off' && done && !brief && !calm()) { setSeen(new Set()); setAt({ j: p.first ?? 0, shown: 0 }); setRunning(false); setPlaying(true) }
    else if (shown < n) setPlaying(true)
  }, [mode])
  useEffect(() => {
    if (mode !== 'on' || playing || every || done || shown < n) return
    const t = setTimeout(brief ? finish : () => { setRunning(true); setPlaying(true) }, (running ? 100 : 1500) / speed)
    return () => clearTimeout(t)
  }, [mode, brief, playing, running, every, done, shown, n, speed])
  // the training waits for this before it goes on: all are tried, and the guess is shown again
  const busy = mode === 'on' && !brief && !every && (!done || playing)

  // in training, bring the drawing and the score line over it into view, above the buttons that float at the bottom
  const view = useRef<HTMLDivElement>(null)
  const follow = p.pace !== undefined && !every && ((mode === 'on' && seen.size > 0) || (running && playing))
  useEffect(() => {
    const el = view.current
    const stage = el?.closest<HTMLElement>(`.${css.walkStage}`)
    if (!follow || !el || !stage) return
    const room = stage.getBoundingClientRect()
    const foot = document.querySelector(`.${css.walkFoot}`)?.getBoundingClientRect()
    const bottom = Math.min(room.bottom, foot?.top ?? room.bottom) - 8
    // the boxes and lines are what has to be seen; the note under them can wait
    const end = (el.querySelector(`.${css.wireBox}`) ?? el).getBoundingClientRect().bottom
    const line = el.getBoundingClientRect().top
    // when the score line and the drawing do not both fit, the drawing alone
    const top = end - line <= bottom - room.top ? line : el.lastElementChild!.getBoundingClientRect().top
    if (end > bottom || top < room.top) stage.scrollBy({ top: top - room.top - 4, behavior: calm() ? 'auto' : 'smooth' })
  }, [follow])

  const total = p.cards[j].slice(0, shown).reduce((sum, v, d) => sum + v * p.pool[d], 0)
  const best = Array.from(seen).reduce((top, i) => (top < 0 || p.scores[i] > p.scores[top] ? i : top), -1)
  const order = p.tokens.map((_, i) => i).sort((a, b) => p.scores[b] - p.scores[a])
  const low = Math.min(0, ...p.scores)
  const high = Math.max(...p.scores, low + 1e-9)

  const run = () => {
    if (done) { setSeen(new Set()); setAt({ j: p.first ?? 0, shown: 0 }); setRunning(false); setPlaying(true); return }
    if (seen.has(j)) setRunning(true)
    setPlaying(!playing)
  }
  const label = playing ? '❚❚ Stop here' : done ? '↻ From the start' : seen.size === 0 ? '▶ Play' : `▶ Try the other ${count - seen.size}`

  const list = listOf(p)
  const choose = (
    <>
      <div className={css.actions}>
        <button type="button" className={`${css.btn} ${!playing && !done ? css.mulGo : ''}`} onClick={run}>{label}</button>
        {!done && <button type="button" className={css.btn} onClick={finish}>Skip to the winner</button>}
        <button type="button" className={css.btn} aria-pressed={every} onClick={() => { setEvery(!every); setPlaying(false) }}>{every ? 'One at a time' : `Show all ${count}`}</button>
        <select className={css.speed} aria-label="Speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
          <option value={0.5}>×0.5</option>
          <option value={1}>×1</option>
          <option value={2}>×2</option>
          <option value={4}>×4</option>
        </select>
      </div>

      <p className={css.mulLead} aria-live="polite">
        {done
          ? <>All {count} tried. <b><CardName t={p.tokens[p.guess]} /></b> has the biggest score, so it is the guess.</>
          : best < 0
            ? <>Press any {p.unit} to multiply its answer card with the {list}.</>
            : <>Press any {p.unit} to see its sums. On top so far: <b><CardName t={p.tokens[best]} /></b> with {num(p.scores[best])}.</>}
      </p>
      <div className={css.board} role="group" aria-label={`Scores. Press a ${p.unit} to look at it.`}>
        {p.tokens.map((t, i) => (
          <button key={i} type="button" data-best={i === best} data-on={!every && i === j} data-seen={seen.has(i)} aria-label={`${spoken(t)}: ${seen.has(i) ? num(p.scores[i]) : 'not tried yet'}`} onClick={() => look(i)}>
            <b><CardName t={t} /></b>
            <span>{seen.has(i) ? num(p.scores[i]) : '·'}</span>
          </button>
        ))}
      </div>

    </>
  )
  // in training the sum comes first, so that it can be seen while it is worked out, on a phone too
  const sumFirst = p.pace !== undefined
  return (
    <div className={css.multiply} data-pg-busy={busy || undefined}>
      {!sumFirst && (
        <>
          <p className={css.mulRule}>
            The <b>{list} stays the same</b>. Each {p.unit} brings its own <b className={css.mulTried}>answer card</b>. Multiply, add up, and that is the {p.unit}'s score. <b>The biggest score is the guess.</b>
          </p>
          {choose}
        </>
      )}

      {!every && (
        <>
          <Pairs p={p} j={j} shown={shown} />
          <div ref={view}>
            <p className={css.mulTotal}>
              Add the {n} results. Score of <b><CardName t={p.tokens[j]} /></b>
              <output>{num(shown === n ? p.scores[j] : total)}</output>
              {shown < n && <small>{shown} of {n} added</small>}
            </p>
            {drawing}
          </div>
        </>
      )}
      {sumFirst && choose}
      {every && p.tokens.map((t, i) => (
        <section key={i} className={css.mulLetter}>
          <p className={css.mulTotal}>
            Score of <b><CardName t={t} /></b>
            <output>{num(p.scores[i])}</output>
          </p>
          <Pairs p={p} j={i} shown={n} />
        </section>
      ))}
      <p className={css.note}>Each column: the {list} number times the card number under it.{p.onCard && ' Drag a number, or press it and type.'}</p>

      {done && (
        <>
          <h2 className={css.mulHead}>Every score becomes a share</h2>
          <ol className={css.standing} style={{ height: (allShares ? count : Math.min(8, count)) * 28, overflow: 'hidden' }}>
            {p.tokens.map((t, i) => (
              <li key={i} className={i === p.guess ? css.chosen : ''} style={{ transform: `translateY(${order.indexOf(i) * 28}px)` }}>
                <b><CardName t={t} /></b>
                <span className={css.scoreBar}>
                  <span style={{ width: `${(2 + (98 * (p.scores[i] - low)) / (high - low)).toFixed(2)}%` }} />
                </span>
                <span>{num(p.scores[i])}</span>
                <span className={css.bar}>
                  <span style={{ width: `${(p.shares[i] * 100).toFixed(2)}%` }} />
                </span>
                <span>{percent(p.shares[i])}</span>
              </li>
            ))}
          </ol>
          {count > 8 && (
            <div className={css.actions}>
              <button type="button" className={css.btn} aria-expanded={allShares} onClick={() => setAllShares(!allShares)}>{allShares ? 'Show the top 8' : `Show all ${count} shares`}</button>
            </div>
          )}
          <p className={css.mulGuess}>
            The guess is <b><CardName t={p.tokens[p.guess]} /></b>, with {percent(p.shares[p.guess])}.
          </p>
        </>
      )}
    </div>
  )
}
