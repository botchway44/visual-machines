'use client'

// Watch an attention or transformer machine learn: say how many rounds, and follow the loss, what it writes,
// its next guess and every weight. The rounds run in a worker.

import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { practiceOf, readClue, stagesOf } from '@/lib/tokens'
import type { LastRound, Score, TokenRound, Where } from '@/lib/train-tokens'
import type { TrainAnswer, TrainAsk } from '@/lib/train-messages'
import type { Pieces, TokenModel, Training } from '@/lib/types'
import { num, percent, show, spoken } from '@/lib/util'
import css from './lab.module.css'
import { Numbers } from './parts'
import { Select } from './select'
import { sheets } from './token-weights'
import { Line } from './train'
import { Modal } from './walk'

type State = { now: TokenModel; from: TokenModel; rounds: TokenRound[]; left: number; last: LastRound | null; said: number[]; shares: number[]; where: Where | null; fresh: boolean; /** the tests: 0 is before any round, 1 the first stage, and so on */ scores: Record<number, { done: number; list: Score[] }> }

/** how much practice is shown on the page */
const SAMPLE = 12

/** The worker that trains, and what it has said. `start` begins again, `run` asks for rounds. */
function useTraining(model: TokenModel, ids: number[]) {
  const worker = useRef<Worker | null>(null)
  const [state, setState] = useState<State>({ now: model, from: model, rounds: [], left: 0, last: null, said: [], shares: [], where: null, fresh: false, scores: {} })
  const fresh = useRef(false)
  const [wrong, setWrong] = useState('')
  const send = (ask: TrainAsk) => worker.current?.postMessage(ask)

  useEffect(() => {
    const made = new Worker(new URL('../../lib/train.worker.ts', import.meta.url))
    worker.current = made
    made.onmessage = ({ data }: MessageEvent<TrainAnswer>) => {
      if (data.type === 'error') {
        setWrong(data.message)
        setState((s) => ({ ...s, left: 0 }))
        return
      }
      const { restarted, rounds, left, now, last, said, shares, where, scores } = data
      setState((s) => {
        const tested = restarted ? {} : s.scores
        return {
          now, last, left, said, shares, where, fresh: restarted ? fresh.current : s.fresh,
          from: restarted ? now : s.from,
          rounds: restarted ? [] : s.rounds.concat(rounds),
          scores: scores?.length ? { ...tested, [where.done ? where.stage + 1 : 0]: { done: where.done, list: scores } } : tested,
        }
      })
    }
    made.onerror = () => {
      setWrong('Training could not be started in this browser.')
      setState((s) => ({ ...s, left: 0 }))
    }
    fresh.current = false
    made.postMessage({ type: 'start', model, fresh: false, ids } satisfies TrainAsk)
    return () => {
      made.terminate()
      worker.current = null
    }
  }, [model, ids])

  return {
    ...state,
    wrong,
    start: (random: boolean) => { setWrong(''); fresh.current = random; send({ type: 'start', model, fresh: random, ids }) },
    run: (rounds: number) => {
      setWrong('')
      setState((s) => ({ ...s, left: rounds }))
      send({ type: 'run', rounds })
    },
    pause: () => send({ type: 'pause' }),
  }
}

/** some pieces of the practice of one stage, as words */
function Sample({ model, pieces }: { model: TokenModel; pieces: Pieces }) {
  const practice = useMemo(() => practiceOf(model, pieces), [model, pieces])
  const { count, lines } = practice
  if (!lines) {
    return (
      <>
        <p className={css.note}>One long text of {pieces.text!.length.toLocaleString('en-US')} letters. It begins:</p>
        <p className={css.trainPractice}>{pieces.text!.slice(0, 400)}…</p>
      </>
    )
  }
  // taken evenly from the whole list, so that every kind of piece is seen
  const different = Array.from(new Set(lines))
  const some = different.length > SAMPLE ? Array.from({ length: SAMPLE }, (_, i) => different[Math.floor((i * different.length) / SAMPLE)]) : different
  return (
    <>
      <p className={css.note}>
        {count.toLocaleString('en-US')} short pieces{different.length < count && `, ${different.length.toLocaleString('en-US')} of them different`}.
        {some.some((l) => l.includes('|')) && ' The mark | shows where the guessing starts.'}
        {some.length < different.length ? ` Here are ${some.length} of them:` : ' Here they are:'}
      </p>
      <p className={css.trainPractice}>{some.join('\n')}</p>
    </>
  )
}

/** what the machine practises on, stage after stage */
function Practice({ model, training }: { model: TokenModel; training: Training }) {
  const [open, setOpen] = useState(false)
  const stages = useMemo(() => stagesOf(training), [training])
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className={css.note}>What it practises on</summary>
      {training.note && <p className={css.note}>{training.note}</p>}
      {open && stages.map((stage, i) => (
        <Fragment key={i}>
          {stages.length > 1 && (
            <p className={css.note}>
              <b>Stage {i + 1}{stage.name ? `: ${stage.name}` : ''}.</b> {stage.rounds.toLocaleString('en-US')} rounds, step size {stage.step}.
            </p>
          )}
          <Sample model={model} pieces={stage} />
        </Fragment>
      ))}
    </details>
  )
}

export function TokenTrainingRoom({ model, text, onKeep, onClose }: {
  model: TokenModel
  /** the text its writing begins with */
  text: string
  onKeep: (trained: TokenModel) => void
  onClose: () => void
}) {
  const training = model.training!
  // what it writes and guesses from is the text on the screen
  const ids = useMemo(() => readClue(model, text).ids, [model, text])
  const { now, from, rounds, left, last, said, shares, where, fresh, scores, wrong, start, run, pause } = useTraining(model, ids)
  const stages = useMemo(() => stagesOf(training), [training])
  const all = stages.reduce((a, s) => a + s.rounds, 0)
  const stage = stages[where?.stage ?? stages.length - 1]
  const pieces = useMemo(() => practiceOf(model, stage).count, [model, stage])
  // what is suggested: from random weights, all the rounds of all the stages; otherwise those of the last stage
  const [asked, setAsked] = useState(String(stages[stages.length - 1].rounds))
  const [key, setKey] = useState('cards')
  const [change, setChange] = useState(false)
  const [every, setEvery] = useState(false)
  const [cell, setCell] = useState<{ row: number; col: number } | null>(null)

  // when these rounds began, for the time that is left; and where a pause stopped them, so that Train can finish them
  const began = useRef({ at: 0, left: 0 })
  const goal = useRef(0)
  const running = left > 0
  const gone = began.current.left - left
  const seconds = running && gone > 0 ? ((performance.now() - began.current.at) / 1000 / gone) * left : 0
  const go = (n: number) => {
    const count = Math.min(Math.round(n), 100000)
    if (!(count > 0)) return
    began.current = { at: performance.now(), left: count }
    run(count)
  }
  const stop = () => {
    goal.current = rounds.length + left
    pause()
  }
  useEffect(() => {
    if (running || !goal.current) return
    if (goal.current > rounds.length) setAsked(String(goal.current - rounds.length))
    goal.current = 0
  }, [running, rounds.length])
  const restart = (random: boolean) => {
    goal.current = 0
    setCell(null)
    setAsked(String(random ? all : stages[stages.length - 1].rounds))
    start(random)
  }

  const unit = model.unit
  // a full stop after a full stop means it has nothing more to say
  const words = said.map((i) => model.tokens[i])
  const end = unit === 'word' ? words.findIndex((w, i) => w === '.' && words[i - 1] === '.') : -1
  // a new line is drawn as ⏎, so that many of them do not push the page down
  const written = words.slice(0, end < 0 ? words.length : end).map((w) => (w === '\n' ? show(w) : w)).join(unit === 'word' ? ' ' : '')
  const top = shares.map((share, i) => ({ share, i })).sort((a, b) => b.share - a.share).slice(0, 3)

  const list = sheets(now)
  const sheet = list.find((s) => s.key === key) ?? list[0]
  const rowsOf = (m: TokenModel) => sheets(m).find((s) => s.key === sheet.key)!.rows
  const then = rowsOf(from)
  const columns = every ? sheet.rows[0].length : Math.min(8, sheet.rows[0].length)
  const thin = Math.max(1, Math.ceil(rounds.length / 200))
  const drawn = rounds.filter((_, i) => i % thin === 0 || i === rounds.length - 1)

  // the last round's move of one number
  const moved = cell && last && sheet.rows[cell.row]?.[cell.col] !== undefined && {
    old: rowsOf(last.before)[cell.row][cell.col],
    blame: rowsOf(last.blame)[cell.row][cell.col],
    move: rowsOf(last.move)[cell.row][cell.col],
    new: sheet.rows[cell.row][cell.col],
  }
  // Adam's moves are small, so its sum needs more places
  const places = training.method === 'plain' ? 4 : 6
  const what = change ? 'Change to' : 'Number in'
  /** a number taken away or multiplied, in brackets when it is below zero */
  const part = (v: number) => (/^[-−]/.test(num(v, places)) ? `(${num(v, places)})` : num(v, places))

  return (
    <Modal title={`Watch ${model.name} train`} full onClose={onClose}>
      <div className={css.trainRoom}>
        <p className={css.note}>
          In one round the machine reads {training.batch < pieces ? `${training.batch} pieces of its practice` : 'all its practice'},
          works out how wrong each weight made it (the blame), and moves every weight a little.{' '}
          {training.method === 'plain'
            ? `new = old − ${stage.step} × blame.`
            : `It uses a method called Adam: a weight goes down when its recent blames are mostly above zero, and up when they are mostly below. It moves by ${stage.step} in the first round, and usually by less after that.`}
        </p>
        {stages.length > 1 && (
          <p className={css.note}>
            It practises in {stages.length} stages, one after the other: {stages.map((s, i) => `${i + 1}. ${s.name ?? 'practice'} (${s.rounds.toLocaleString('en-US')} rounds)`).join('; ')}.
            {!fresh && ` Training the machine as it is goes on with stage ${stages.length}. Press “Start from random weights” to go through them all.`}
            {all >= 2000 && ` All ${all.toLocaleString('en-US')} rounds can take from half a minute to several minutes, depending on your computer. You can pause at any time, look, and press Train to go on.`}
          </p>
        )}
        <div className={css.trainBar}>
          <label>Rounds <input type="number" min={1} max={100000} value={asked} onChange={(e) => setAsked(e.target.value)} /></label>
          {running
            ? <button type="button" className={css.primary} onClick={stop}>Pause ({left} to go)</button>
            : <button type="button" className={css.primary} onClick={() => go(Number(asked))}>Train</button>}
          <button type="button" className={css.btn} disabled={running} onClick={() => go(1)}>One round</button>
          <button type="button" className={css.btn} onClick={() => restart(true)}>Start from random weights</button>
          <button type="button" className={css.btn} onClick={() => restart(false)}>Start from the machine as it was</button>
        </div>
        {seconds > 5 && <p className={css.note}>About {seconds < 55 ? `${Math.ceil(seconds / 10) * 10} seconds` : seconds < 90 ? '1 minute' : `${Math.round(seconds / 60)} minutes`} left.</p>}
        {wrong && <p className={css.warn} role="alert">{wrong}</p>}

        <p className={css.note} aria-live="polite">
          Rounds trained: <b className={css.mono}>{rounds.length.toLocaleString('en-US')}</b>
          {stages.length > 1 && where && fresh && ` · now in stage ${where.stage + 1}: ${stage.name ?? 'practice'}, ${where.done > stage.rounds ? `${where.done.toLocaleString('en-US')} rounds, more than its ${stage.rounds.toLocaleString('en-US')}` : `${where.done.toLocaleString('en-US')} of ${stage.rounds.toLocaleString('en-US')}`}`}
        </p>
        {Object.entries(scores).map(([i, { done, list }]) => (
          <p className={css.note} key={i}>
            {done === 0 ? (fresh ? 'Before any practice' : 'As it was') : `${fresh && stages.length > 1 ? `Stage ${i}, after` : 'After'} ${done.toLocaleString('en-US')} ${fresh ? '' : 'more '}${done === 1 ? 'round' : 'rounds'}`}
            , on what it never practised:{' '}
            {list.map((s, n) => <span key={s.name}>{n > 0 && '; '}{s.name} <b className={css.mono}>{percent(s.right / s.total)}</b></span>)}
          </p>
        ))}
        {rounds.length > 0 && (
          <>
            <div className={css.trainCharts}>
              <Line values={drawn.map((r) => r.loss)} label="Loss (how wrong, lower is better)" format={(v) => num(v, 3)} />
              <Line values={drawn.map((r) => r.right / (r.total || 1))} label="Right guesses" format={(v) => `${Math.round(v * 100)}%`} />
            </div>
            {training.batch < pieces && <p className={css.note}>Each round reads different pieces, so the lines go up and down as they go.</p>}
          </>
        )}
        <p className={css.note}>From “{text}” it {model.everyAsks ? 'writes' : 'guesses'} now:</p>
        <p className={css.trainSaid}>{written}</p>
        <p className={css.note}>
          Its biggest shares for the next {unit}:{' '}
          {top.map(({ share, i }, n) => <span key={i}>{n > 0 && ', '}<b className={css.mono}>{show(model.tokens[i])}</b> {percent(share)}</span>)}
        </p>
        <Practice model={model} training={training} />

        <div className={css.trainBar}>
          <Select label="Table" value={list.indexOf(sheet)} options={list.map((s) => s.name)} onChange={(i) => { setKey(list[i].key); setCell(null) }} />
          <Select label="Show" value={change ? 1 : 0} options={['The weights now', 'What changed since the start']} onChange={(i) => setChange(i === 1)} />
          {sheet.rows[0].length > 8 && <button type="button" className={css.btn} aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'Show 8 columns' : `Show all ${sheet.rows[0].length} columns`}</button>}
        </div>
        {moved && cell ? (
          <p className={css.trainSum} aria-live="polite">
            {sheet.name}, row {sheet.names[cell.row]}, number {cell.col + 1}, last round:{' '}
            <b>{num(moved.old, places)} − {training.method === 'plain' ? `${stage.step} × ${part(moved.blame)}` : part(moved.move)} = {num(moved.new, places)}</b>
            {training.method === 'plain'
              ? ' (old − step × blame = new)'
              : ` (old − move = new). Its blame was ${num(moved.blame, places)}. Adam works out the move from this blame and the ones before it.`}
          </p>
        ) : (
          <p className={css.note}>{last ? 'Tap a number to see how the last round moved it.' : 'Train at least one round, then tap a number to see how the last round moved it.'}</p>
        )}
        <Numbers
          rows={sheet.rows.map((row, r) => ({
            name: sheet.names[r],
            said: `${what} ${sheet.name}, row ${spoken(sheet.names[r])}`,
            values: row.slice(0, columns).map((v, d) => (change ? v - then[r][d] : v)),
            open: last ? (d: number) => setCell({ row: r, col: d }) : undefined,
          }))}
        />

        <div className={css.trainBar}>
          <button type="button" className={css.primary} disabled={running || rounds.length === 0} onClick={() => onKeep(now)}>Use these weights on the screen</button>
        </div>
      </div>
    </Modal>
  )
}
