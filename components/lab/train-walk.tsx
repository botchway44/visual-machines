'use client'

import { tokensOf, written } from '@/lib/vocab'
import { madeHere } from '@/lib/new-machine'
import { clearPlace, readPlace, savePlace } from '@/lib/place'
// Watch a machine learn. A round is walked through like a guess: one step on the screen, the same pill at the
// bottom. Play goes on into the next rounds. The rounds themselves are worked out in a worker.

import { useEffect, useMemo, useRef, useState } from 'react'
import { trainCode } from '@/lib/code'
import { engine } from '@/lib/engine'
import { practiceOf, readClue, stagesOf } from '@/lib/tokens'
import { scoresOf, writes as tokensAfter } from '@/lib/train-tokens'
import { Calc, cardShow, tablesShown, tokenShow } from '@/lib/train-show'
import type { Done, History, WalkAnswer, WalkAsk } from '@/lib/walk-messages'
import type { Model, Pieces, TokenModel, Training } from '@/lib/types'
import { num, percent, show as mark, spoken } from '@/lib/util'
import { Numbers, Reload } from './parts'
import { Select } from './select'
import { Count } from './stage'
import { Line } from './train'
import { CalcView } from './train-bits'
import { BeforeAfter, CardPicks, cardTrainParts, lossAfter, WeightChoice } from './train-card-parts'
import { chosen, TokenBeforeAfter, TokenPicks, TokenWeightChoice, tokenTrainParts, weightOf } from './train-token-parts'
import { Part, SettingsButton, Shell, waitOf, Walk } from './walk'
import css from './lab.module.css'

const isToken = (m: Model | TokenModel): m is TokenModel => 'kind' in m

/** what the card machine writes, always taking its biggest share */
function cardWrites(model: Model, start: string) {
  let text = start
  for (let i = 0; i < (model.things ? 12 : 60); i++) text += model.alphabet[engine.forward(model, text).guess]
  return written(model, text, (ch) => ch)
}

function tokenWrites(model: TokenModel, ids: number[]) {
  const said = tokensAfter(model, ids, model.everyAsks ? (model.unit === 'word' ? 14 : 60) : 1)
  const words = said.map((i) => model.tokens[i])
  // a full stop after a full stop means it has nothing more to say
  const end = model.unit === 'word' ? words.findIndex((w, i) => w === '.' && words[i - 1] === '.') : -1
  return words.slice(0, end < 0 ? words.length : end).map((w) => (w === '\n' ? mark(w) : w)).join(model.unit === 'word' ? ' ' : '')
}

type Busy = { done: number; target: number; from: number; at: number }

function timeLeft({ done, target, from, at }: Busy) {
  if (done <= from) return ''
  const seconds = ((performance.now() - at) / 1000 / (done - from)) * (target - done)
  if (seconds < 5) return ''
  return ` About ${seconds < 55 ? `${Math.ceil(seconds / 10) * 10} seconds` : seconds < 90 ? '1 minute' : `${Math.round(seconds / 60)} minutes`} left.`
}

/** how long play takes for one round, in words */
function roundTime(parts: Part[], brief: boolean) {
  // below the sums there are tables, which play goes down through when it shows every sum
  const seconds = parts.reduce((s, p) => s + waitOf(p, brief) / 1000 + (brief ? 0 : 4), 0)
  return seconds < 90 ? `${Math.round(seconds / 10) * 10} seconds` : `${Math.round(seconds / 60)} minutes`
}

/** the worker, the round that was asked for, and the round that has come */
function useRounds(model: Model | TokenModel, random: boolean, round: number) {
  const worker = useRef<Worker | null>(null)
  const [got, setGot] = useState<{ data: Done; key: string } | null>(null)
  const [busy, setBusy] = useState<Busy | null>(null)
  const [wrong, setWrong] = useState('')
  /** the worker itself did not start, or broke: only a reload helps */
  const [broken, setBroken] = useState(false)
  const key = `${model.id} ${random}`

  useEffect(() => {
    const made = new Worker(new URL('../../lib/walk.worker.ts', import.meta.url))
    worker.current = made
    made.onmessage = ({ data }: MessageEvent<WalkAnswer>) => {
      if (data.type === 'error') {
        setBusy(null)
        setWrong(data.message)
      } else if (data.type === 'busy') {
        // when this wait began, to say how long is left
        setBusy((was) => (was && was.target === data.target ? { ...data, from: was.from, at: was.at } : { ...data, from: data.done, at: performance.now() }))
      }
      else {
        setBusy(null)
        setGot({ data, key })
      }
    }
    made.onerror = () => {
      setBusy(null)
      setBroken(true)
    }
    setBroken(false)
    setWrong('')
    setBusy(null)
    made.postMessage({ type: 'start', model, random } satisfies WalkAsk)
    return () => {
      made.terminate()
      worker.current = null
    }
  }, [model, random])

  useEffect(() => {
    setWrong('')
    worker.current?.postMessage({ type: 'go', round } satisfies WalkAsk)
  }, [model, random, round])

  // what came for another start is not shown
  const data = got?.key === key ? got.data : null
  const problem = broken ? 'Training could not be started. The site may have been updated while this page was open. Reload the page and try again.' : wrong
  return { data, busy, wrong: problem, broken, waiting: !problem && data?.round !== round }
}

export function TrainWalk({ model, text, onKeep, onClose }: {
  model: Model | TokenModel
  /** the text its writing begins with */
  text: string
  onKeep: (trained: Model | TokenModel) => void
  /** with the machine as it was after the round on the screen, if there is one */
  onClose: (left?: { trained: Model | TokenModel; round: number; random: boolean }) => void
}) {
  const training = isToken(model) ? model.training! : null
  const stages = useMemo(() => (training ? stagesOf(training) : []), [training])
  // the worksheets start from the weights they give; everything else is first seen learning from nothing
  // after a reload, the screen the reader was on
  const [saved] = useState(() => { const p = readPlace(); return p?.id === model.id ? p : null })
  const [random, setRandom] = useState(saved?.random ?? !('questions' in model && model.questions))
  const suggested = isToken(model)
    ? random ? stages.reduce((a, s) => a + s.rounds, 0) : stages[stages.length - 1].rounds
    : model.training?.rounds ?? 100
  const [last, setLast] = useState<number | null>(saved?.last ?? null)
  const total = last ?? suggested
  const [round, setRound] = useState(saved?.round ?? 1)
  const [quick, setQuick] = useState(saved?.quick ?? false)
  /** play shows one sum of every step, not every kind of sum */
  const [brief, setBrief] = useState(saved?.brief ?? false)
  const [jump, setJump] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [part, setPart] = useState(saved?.part ?? 0)
  const [flow, setFlow] = useState(false)
  const [flowWidth, setFlowWidth] = useState(320)
  const [drawer, setDrawer] = useState(false)
  const [setup, setSetup] = useState(false)
  const [calc, setCalc] = useState<Calc | null>(null)
  const [g, setG] = useState(0)
  const [e, setE] = useState(0)
  const [i, setI] = useState<number | null>(null)
  const [weight, setWeight] = useState<CardPicks['weight'] | TokenPicks['weight'] | null>(null)

  useEffect(() => {
    savePlace({ id: model.id, model: !isToken(model) && madeHere(model.id) ? model : undefined, round, part, random, quick, brief, last })
  }, [model, round, part, random, quick, brief, last])

  const { data, busy, wrong, broken, waiting } = useRounds(model, random, round)
  const cards = useMemo(() => (data?.kind === 'card' ? cardShow(data.before, data.after) : null), [data])
  const tokens = useMemo(() => (data?.kind === 'token' ? tokenShow(data.shown) : null), [data])
  // the number followed stays the same from round to round: at first, the one with the most blame
  useEffect(() => {
    if (!weight && cards) setWeight(cards.start())
    if (!weight && tokens) setWeight(tokens.start())
  }, [cards, tokens, weight])

  const ids = useMemo(() => (isToken(model) ? readClue(model, text).ids : []), [model, text])

  const goRound = (to: number) => {
    setCalc(null)
    setRound(Math.max(1, Math.min(total, Math.round(to) || 1)))
  }
  const choose = (whole: boolean, one: boolean) => {
    if (whole !== quick) setPart(0)
    setQuick(whole)
    setBrief(one)
  }
  const toEnd = () => {
    setPlaying(false)
    setQuick(true)
    setPart(0)
    goRound(total)
    setSetup(false)
  }
  const restart = (to: boolean) => {
    if (to === random) return
    setPlaying(false)
    setRandom(to)
    setLast(null)
    setRound(1)
    setPart(0)
    setWeight(null)
    setCalc(null)
  }

  let parts: Part[] = []
  const show = cards ?? tokens
  if (cards && weight && 'set' in weight) {
    const picks: CardPicks = { g, setG, weight, setWeight }
    const before = data!.round - 1
    parts = cardTrainParts({ show: cards, picks, open: setCalc, writes: (m) => cardWrites(m, text) })
      .map((p) => ({ ...p, code: random ? trainCode(model as Model, p.key, Math.min(g, cards.questions.length - 1), before) : undefined }))
    if (quick) {
      const at = Math.min(g, cards.questions.length - 1)
      parts = [{
        key: 'quick',
        title: `Round ${data!.round.toLocaleString('en-US')}`,
        say: 'Whole rounds: the same steps, only the numbers that changed.',
        wait: 1100,
        body: (
          <Quick data={data!}>
            <p className={css.note}>Loss for question {(at + 1).toLocaleString('en-US')}, {cards.titleOf(at)}: {num(cards.question(at).loss, 4)} → {num(lossAfter(cards, at), 4)}</p>
            <BeforeAfter show={cards} g={at} />
            <WeightChoice show={cards} picks={picks} />
            <CalcView quiet calc={cards.change(weight.set, weight.row, weight.col)} />
            <p className={css.note}>What it writes now:</p>
            <p className={css.trainSaid}>{cardWrites(cards.after, text)}</p>
          </Quick>
        ),
      }]
    }
  }
  if (tokens && weight && 'key' in weight) {
    const picks: TokenPicks = { e, setE, i, setI, weight, setWeight }
    parts = tokenTrainParts({ show: tokens, picks, open: setCalc, writes: (m) => tokenWrites(m, ids) })
    if (quick) {
      const at = chosen(tokens, picks)
      const w = weightOf(tokens, weight)
      parts = [{
        key: 'quick',
        title: `Round ${data!.round.toLocaleString('en-US')}`,
        say: 'Whole rounds: the same steps, only the numbers that changed.',
        wait: 1100,
        body: (
          <Quick data={data!}>
            <p className={css.note}>What it writes now from “{text}”:</p>
            <p className={css.trainSaid}>{tokenWrites(tokens.after, ids)}</p>
            <p className={css.note}>One guess of this round, piece {at.e + 1}, place {at.i + 1}. The right answer is “{mark(tokens.before.tokens[tokens.examples[at.e].targets[at.i]])}”.</p>
            <TokenBeforeAfter show={tokens} e={at.e} i={at.i} />
            <TokenWeightChoice show={tokens} picks={picks} />
            <CalcView quiet calc={tokens.change(w.key, w.row, w.col).at(-1)!} />
          </Quick>
        ),
      }]
    }
  }
  if (!parts.length && wrong) parts = [{
    key: 'wait',
    title: 'Training did not start',
    say: wrong,
    body: broken ? <div className={css.actions} style={{ justifyContent: 'center' }}><Reload /></div> : null,
  }]
  if (!parts.length) parts = [{ key: 'wait', title: 'Getting ready', say: 'Working out the first round.', body: null }]

  const leave = () => {
    clearPlace()
    onClose(data ? { trained: data.kind === 'card' ? data.after : data.shown.after, round: data.round, random } : undefined)
  }
  const keep = (trained: Model | TokenModel) => { clearPlace(); onKeep(trained) }
  const at = Math.min(part, parts.length - 1)
  const shell: Shell = {
    view: 'walk', setView: leave, part: at, setPart, drawer, setDrawer, setup, setSetup,
    flow, setFlow, flowWidth, setFlowWidth,
  }
  const stage = data?.kind === 'token' && stages.length > 1 && random ? stages[data.stage] : null
  // only for a real wait: one more round is quick, and a word that comes and goes would flicker
  const still = data && data.round !== round ? ` The numbers on the screen are still those of round ${data.round.toLocaleString('en-US')}.` : ''
  const note = wrong || (busy ? `Every round before it has to be worked out first: ${busy.done.toLocaleString('en-US')} of ${busy.target.toLocaleString('en-US')} done.${timeLeft(busy)}${still}` : '')

  return (
    <Walk
      shell={shell}
      machine={null}
      setup={
        <div className={css.trainSetup}>
          <div className={css.openAs}>
            <button type="button" onClick={() => { setSetup(false); setFlow(true) }}>Every step, as a list</button>
            <button type="button" disabled={!data} onClick={() => { setSetup(false); setDrawer(true) }}>Charts and weights</button>
          </div>
          <section>
            <h3>Start from</h3>
            <div className={css.seg} role="group" aria-label="Start from">
              <button type="button" aria-pressed={random} onClick={() => restart(true)}>Random numbers</button>
              <button type="button" aria-pressed={!random} onClick={() => restart(false)}>The machine as it is</button>
            </div>
            <p className={css.note}>{random ? 'All the numbers (weights) start random. The machine knows nothing yet.' : 'Training goes on from the numbers (weights) the machine has now.'}</p>
          </section>
          <section>
            <h3>Round</h3>
            <div className={css.roundRow}>
              <button type="button" className={css.btn} aria-label="Round before" disabled={round <= 1} onClick={() => goRound(round - 1)}>‹</button>
              <NumberBox label="Round" value={round} onChange={goRound} />
              <button type="button" className={css.btn} aria-label="Next round" disabled={round >= total} onClick={() => goRound(round + 1)}>›</button>
              <label>
                of
                <NumberBox label="Last round" value={total} onChange={(n) => { const to = Math.max(1, Math.min(100000, n)); setLast(to); if (round > to) goRound(to) }} />
              </label>
            </div>
            <button type="button" className={css.btn} disabled={round >= total && quick} onClick={toEnd}>Jump to the end</button>
            {stage && data?.kind === 'token' && <p className={css.note}>Practice stage {data.stage + 1} of {stages.length}: {stage.name ?? 'practice'}.</p>}
            {note && <p className={css.note}>{note}</p>}
          </section>
          <section>
            <h3>How much to show</h3>
            <div className={css.seg} role="group" aria-label="How much to show">
              <button type="button" aria-pressed={!quick && !brief} onClick={() => choose(false, false)}>Every sum</button>
              <button type="button" aria-pressed={!quick && brief} onClick={() => choose(false, true)}>One sum a step</button>
              <button type="button" aria-pressed={quick} onClick={() => choose(true, brief)}>Whole rounds</button>
            </div>
            {quick ? (
              <label className={css.jump}>
                Play moves
                <select className={css.speed} value={jump} onChange={(ev) => setJump(Number(ev.target.value))}>
                  {[1, 10, 100].map((k) => <option key={k} value={k}>{k} {k === 1 ? 'round' : 'rounds'}</option>)}
                </select>
                at a time
              </label>
            ) : <p className={css.note}>Play goes through every step of a round, then on to the next round. {brief ? 'It shows one sum in each step.' : 'It shows each kind of sum in each step.'}{data && ` A round takes about ${roundTime(parts, brief)} at ×1.`}</p>}
          </section>
        </div>
      }
      flow={parts.map((p) => ({ key: p.key, title: p.title, body: () => null }))}
      parts={parts}
      sheet={calc && <CalcView calc={calc} />}
      onSheetClose={() => setCalc(null)}
      drawerTitle="Numbers over all rounds"
      drawer={data && <Overall model={model} data={data} text={text} writes={data.kind === 'card' ? cardWrites(data.after, text) : tokenWrites(data.shown.after, ids)} onKeep={keep} />}
      playing={playing}
      onPlaying={setPlaying}
      hold={waiting || !show}
      run={round}
      brief={brief && !quick}
      onEnd={() => {
        if (round >= total) return false
        goRound(round + (quick ? jump : 1))
        setPart(0)
        return true
      }}
      beyond={{
        back: round > 1 ? () => { goRound(round - (quick ? jump : 1)); setPart(parts.length - 1) } : undefined,
        next: round < total ? () => { goRound(round + (quick ? jump : 1)); setPart(0) } : undefined,
      }}
      head={
        <header className={css.trainHead}>
          <button type="button" className={css.back} aria-label="Back to typing" title="Back to typing" onClick={leave}>
            <svg width="10" height="16" viewBox="0 0 10 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2 2 8l6 6" /></svg>
          </button>
          <p>Watch {model.name} train</p>
          <SettingsButton onClick={() => setSetup(true)} />
        </header>
      }
      top={
        <div className={css.roundLine}>
          <button type="button" aria-haspopup="dialog" title="Choose the round and the start" onClick={() => setSetup(true)}>
            Round {round.toLocaleString('en-US')} of {total.toLocaleString('en-US')}, from {random ? 'random numbers' : 'the machine as it is'}
          </button>
          {round < total && <button type="button" className={css.toEnd} onClick={toEnd}>Jump to the end
            <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true" style={{ display: 'inline-block', verticalAlign: '-2px', marginLeft: '0.4rem' }}>
              <path d="M2 3l6 5-6 5zM8 3l5 5-5 5zM13 3h1.6v10H13z" />
            </svg>
          </button>}
          <p role="status">{wrong && !show ? '' : <>{note} {broken && <Reload />}</>}</p>
        </div>
      }
    />
  )
}

/** a number that is taken when Enter is pressed or the box is left */
function NumberBox({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const take = () => {
    // "3,300" is a number too; what is no number leaves the box as it was
    const typed = (draft ?? '').replace(/[,\s]/g, '')
    const n = Number(typed.replace('−', '-'))
    if (typed && Number.isFinite(n)) onChange(Math.max(1, Math.round(n)))
    setDraft(null)
  }
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={label}
      value={draft ?? String(value)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={take}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
    />
  )
}

/** one whole round on a single screen */
function Quick({ data, children }: { data: Done; children: React.ReactNode }) {
  return (
    <>
      <div className={css.quickBig}>
        <p><span>loss (cross-entropy), lower is better</span><b><Count value={data.loss} text={(v) => num(v, 4)} /></b></p>
        <p><span>right guesses</span><b><Count value={data.right / (data.total || 1)} text={percent} /></b></p>
      </div>
      {data.history.length > 1 && <Line values={data.history.map((h: History[number]) => h.loss)} label={`Loss, rounds 1 to ${data.round}`} format={(v) => num(v, 3)} />}
      {children}
    </>
  )
}

/** how much practice is shown */
const SAMPLE = 12

function Sample({ model, pieces }: { model: TokenModel; pieces: Pieces }) {
  const { count, lines } = useMemo(() => practiceOf(model, pieces), [model, pieces])
  if (!lines) {
    return (
      <>
        <p className={css.note}>One long text of {pieces.text!.length.toLocaleString('en-US')} letters. It begins:</p>
        <p className={css.trainPractice}>{pieces.text!.slice(0, 400)}…</p>
      </>
    )
  }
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

function Practice({ model, training }: { model: TokenModel; training: Training }) {
  const [open, setOpen] = useState(false)
  const stages = useMemo(() => stagesOf(training), [training])
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className={css.note}>What it practises on (training data)</summary>
      {training.note && <p className={css.note}>{training.note}</p>}
      {open && stages.map((stage, i) => (
        <div key={i}>
          {stages.length > 1 && <p className={css.note}><b>Stage {i + 1}{stage.name ? `: ${stage.name}` : ''}.</b> {stage.rounds.toLocaleString('en-US')} rounds, step size (learning rate) {stage.step}.</p>}
          <Sample model={model} pieces={stage} />
        </div>
      ))}
    </details>
  )
}

/** the second view: the charts, what it writes, and every weight after the round on the screen */
function Overall({ model, data, text, writes, onKeep }: { model: Model | TokenModel; data: Done; text: string; writes: string; onKeep: (m: Model | TokenModel) => void }) {
  const [table, setTable] = useState(0)
  const after = data.kind === 'card' ? data.after : data.shown.after
  const scores = useMemo(() => (isToken(after) ? scoresOf(after) : []), [after])
  const lists = isToken(after)
    ? tablesShown(after).map((t) => ({ name: t.name, rows: t.rows(after), names: t.rows(after).map((_, r) => t.rowName(r)) }))
    : (after.answer ? ['clue', 'answer'] as const : ['clue'] as const).map((k) => ({ name: after.answer ? `${k} cards` : 'cards', rows: after[k]!, names: tokensOf(after).map(mark) }))
  const sheet = lists[Math.min(table, lists.length - 1)]
  return (
    <div className={css.trainRoom}>
      <p className={css.note}>After round <b className={css.mono}>{data.round.toLocaleString('en-US')}</b>.</p>
      <div className={css.trainCharts}>
        <Line values={data.history.map((h) => h.loss)} label="Loss (cross-entropy), lower is better" format={(v) => num(v, 3)} />
        <Line values={data.history.map((h) => h.right)} label="Right guesses" format={(v) => `${Math.round(v * 100)}%`} />
      </div>
      <p className={css.note}>From “{isToken(model) ? text : written(model, text, (c) => c)}” it {isToken(after) && !after.everyAsks ? 'guesses' : 'writes'} now:</p>
      <p className={css.trainSaid}>{writes}</p>
      {scores.length > 0 && (
        <p className={css.note}>On what it never practised: {scores.map((s, n) => <span key={s.name}>{n > 0 && '; '}{s.name} <b className={css.mono}>{percent(s.right / s.total)}</b></span>)}</p>
      )}
      {isToken(model) && <Practice model={model} training={model.training!} />}
      <div className={css.trainBar}>
        <Select label="Table" value={lists.indexOf(sheet)} options={lists.map((s) => s.name)} onChange={setTable} />
      </div>
      <Numbers rows={sheet.rows.map((row, r) => ({ name: sheet.names[r], said: `${sheet.name}, row ${spoken(sheet.names[r])}`, values: row }))} />
      <div className={css.trainBar}>
        <button type="button" className={css.primary} onClick={() => onKeep(after)}>Use these numbers on the screen</button>
      </div>
    </div>
  )
}
