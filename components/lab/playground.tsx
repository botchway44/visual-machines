'use client'

import { ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { CardMap } from './card-map'
import { cardParts } from './card-parts'
import { cardFlow } from './flow'
import { MachinePicker, Setup } from './setup'
import { Editor } from './stage'
import { Composer, WriteMode } from './composer'
import { Change, Debugger } from './debugger'
import { engine, prepareClue, traceQuestions } from '@/lib/engine'
import { Panel } from './panel'
import { Focus, Pipeline } from './pipeline'
import { presets } from '@/lib/presets'
import { Round, Train } from './train'
import type { Model, TokenModel } from '@/lib/types'
import { useDebugger } from './use-debugger'
import { Cell, known, makeClue, percent, pickAt, rescore, setWeight, show, spoken, tidy, answerCards } from '@/lib/util'
import { missingLetters, Shell, Start, Walk } from './walk'
import { WeightEditor, Weights } from './weights'
import css from './playground.module.css'

// Start with the trained 8-number machine, and invite the reader to a 2-number one later.
const first = presets.find((m) => m.id === 'final-8') ?? presets[0]
const small = presets.find((m) => m.id === 'two-cards-2')

type Props = {
  /** a file that was loaded while the other family was on screen */
  initial: Model | null
  onOther: (model: TokenModel) => void
  families: ReactNode
  shell: Shell
  /** a lesson's machine of the other family was chosen */
  onLesson: (id: string) => void
}

export function CardPlayground({ initial, onOther, families, shell, onLesson }: Props) {
  const [model, setModel] = useState<Model>(initial ?? first)
  const [base, setBase] = useState<Model>(initial ?? first) // what "reset" goes back to
  const [text, setText] = useState('the ')
  const [hover, setHover] = useState<number | null>(null)
  const [selected, setSelected] = useState<Cell | null>(null)
  const [writing, setWriting] = useState(false)
  const [mode, setMode] = useState<WriteMode>('top')
  const [drawn, setDrawn] = useState<{ number: number; ch: string } | null>(null)
  const [debugging, setDebugging] = useState(false)
  const [walked, setWalked] = useState(false)
  const [answer, setAnswer] = useState<string | null>(null)
  const [kept, setKept] = useState<{ before: Model; after: Model; change: Change } | null>(null)
  const [whole, setWhole] = useState(false) // step through a whole training round (worksheets)
  const [training, setTraining] = useState(false)
  const [rounds, setRounds] = useState<Round[]>([])
  const [trainError, setTrainError] = useState('')
  const [ready, setReady] = useState(false)
  const writtenFrom = useRef(0)

  const clue = useMemo(() => makeClue(model, text), [model, text])
  const forward = useMemo(() => engine.forward(model, clue.letters), [model, clue.letters])
  const right = answer !== null && model.alphabet.includes(answer) ? answer : null
  const answerIndex = right === null ? -1 : model.alphabet.indexOf(right)

  // The full trace is only built while somebody is stepping through it.
  const rounds8 = !!model.questions && model.questions.length <= 8
  const wholeOn = whole && rounds8
  const steps = useMemo(() => {
    if (!debugging) return null
    try {
      return wholeOn ? traceQuestions(model) : engine.trace(model, clue.letters, right ?? undefined)
    } catch {
      return null // the panel says so
    }
  }, [debugging, wholeOn, model, clue.letters, right])
  const dbg = useDebugger(steps)
  const focus: Focus | null = dbg.node
    ? { phase: dbg.node.step.phase, letter: dbg.node.step.letter ?? null, refs: dbg.node.step.refs ?? [] }
    : null

  // What one change for this one question would do. It is worked out on a copy.
  const preview = useMemo(() => {
    if (!debugging || right === null) return null
    const asked = prepareClue(model, clue.letters).clue
    const after = engine.trainRound({ ...model, questions: [{ clue: asked, answer: right }] }).model
    const at = model.alphabet.indexOf(right)
    const change: Change = { before: forward.shares[at], after: engine.forward(after, clue.letters).shares[at], kept: false }
    // keep the model's own practice material
    return { after: { ...model, clue: after.clue, answer: after.answer }, change }
  }, [debugging, right, model, clue.letters, forward])
  const change: Change | null = kept && kept.after === model ? { ...kept.change, kept: true } : (preview?.change ?? null)

  const load = (next: Model) => {
    setTraining(false)
    setWriting(false)
    setModel(next)
    setBase(next)
    setSelected(null)
    setRounds([])
    setTrainError('')
    setKept(null)
    setAnswer(null)
    setWhole(false)
    setHover(null)
    setText((t) => tidy(next, t))
  }

  // Read the machine and the clue from the address, once.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const found = initial ? undefined : presets.find((m) => m.id === q.get('model'))
    if (found) {
      setModel(found)
      setBase(found)
    }
    const t = q.get('text')
    if (t !== null) setText(tidy(found ?? first, t.slice(0, 200)))
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready || writing) return
    const t = setTimeout(() => {
      const q = new URLSearchParams()
      if (presets.some((m) => m.id === model.id)) q.set('model', model.id)
      q.set('text', text.slice(-40))
      window.history.replaceState(window.history.state, '', `${window.location.pathname}?${q}`)
    }, 400)
    return () => clearTimeout(t)
  }, [ready, writing, model.id, text])

  const accept = (letter: number) => {
    setWriting(false)
    setText((t) => t + model.alphabet[letter])
  }

  const write = (on: boolean) => {
    if (on) writtenFrom.current = text.length
    setWriting(on)
  }

  // "Write more": one letter at a time.
  useEffect(() => {
    if (!writing) return
    const t = setTimeout(() => {
      let letter = forward.guess
      if (mode === 'draw') {
        const number = Math.random()
        letter = pickAt(forward.shares, number)
        setDrawn({ number, ch: model.alphabet[letter] })
      }
      setText((s) => s + model.alphabet[letter])
      if (text.length - writtenFrom.current >= 120) setWriting(false)
    }, 450)
    return () => clearTimeout(t)
  }, [writing, mode, forward, model, text])

  const trainStep = (from: Model, many: boolean) => {
    let next = from
    const done: Round[] = []
    const started = performance.now()
    do {
      const r = engine.trainRound(next)
      if (!Number.isFinite(r.loss)) {
        setTraining(false)
        setTrainError('The numbers grew too large, so training stopped. Reset the weights to start again.')
        return
      }
      next = r.model
      done.push({ loss: r.loss, right: r.right, total: r.total })
    } while (many && done.length < 10 && performance.now() - started < 30)
    setModel(next)
    setRounds((list) => [...list, ...done])
  }

  // Training runs in small batches, with a pause between them so the page stays usable.
  useEffect(() => {
    if (!training) return
    const t = setTimeout(() => trainStep(model, true), 60)
    return () => clearTimeout(t)
  }, [training, model])

  const showMe = () => {
    setWhole(false)
    setDebugging(true)
    setWalked(true)
    dbg.restart()
    dbg.setPlaying(true)
    focusDebugger()
  }

  // Bring the debugger into view and give it the keyboard, so the arrow keys work at once.
  const focusDebugger = () => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document.getElementById('pg-debug')?.scrollIntoView({ block: 'start' })
        document.getElementById('pg-step')?.focus({ preventScroll: true })
      })
    )
  }

  const goPhase = (phase: string) => {
    setWhole(false)
    setDebugging(true)
    dbg.toPhase(phase)
  }

  const reset = () => {
    setTraining(false)
    setModel(base)
    setRounds([])
    setTrainError('')
    setKept(null)
  }

  const isFirst = base.id === first.id
  const lossStep = steps?.find((s) => s.id === 'loss')

  // Things the reader bends by hand in the walk-through. They are dropped when the machine or clue changes.
  const stamp = useMemo(() => ({}), [model, clue.letters])
  const [bent, setBent] = useState<{ pool: number[]; stamp: object } | null>(null)
  const [forced, setForced] = useState<{ letter: number; stamp: object } | null>(null)
  const pool = bent && bent.stamp === stamp ? bent.pool : null
  const seen = useMemo(() => (pool ? { ids: forward.ids, pool, ...rescore(answerCards(model), pool) } : forward), [pool, forward, model])
  const picked = forced && forced.stamp === stamp ? forced.letter : seen.guess

  const closeSheet = () => {
    dbg.restart()
    setDebugging(false)
  }
  const goView = (view: Shell['view']) => {
    setWriting(false)
    closeSheet()
    shell.setView(view)
  }
  const answerWith = (a: string | null) => {
    setAnswer(a === null ? null : known(model, a))
    setKept(null)
  }

  const debuggerPanel = (
    <Debugger
      vocab={Array.from(model.alphabet)}
      dbg={dbg}
      open={debugging}
      round={rounds8 ? { on: wholeOn, toggle: () => { setDebugging(true); setWhole(!wholeOn); dbg.restart() } } : null}
      guess={forward.guess}
      answer={right}
      change={change}
      onOpen={() => {
        setDebugging(true)
        focusDebugger()
      }}
      invite={
        walked && !dbg.playing && small && base.id !== small.id ? (
          <p className={css.note}>
            Next: a machine with only 2 numbers on each card, where you can see the cards on a map.{' '}
            <button type="button" className={css.link} onClick={() => load(small)}>Try “{small.name}”</button>
          </p>
        ) : null
      }
      onClose={closeSheet}
      onAnswer={answerWith}
      onKeep={() => {
        if (!preview) return
        setKept({ before: model, after: preview.after, change: preview.change })
        setModel(preview.after)
      }}
      onUndo={() => {
        if (kept) setModel(kept.before)
        setKept(null)
      }}
    />
  )
  const weightsPanel = (between?: ReactNode) => (
    <Weights
      between={between}
      model={model}
      models={presets}
      clue={clue.letters}
      forward={forward}
      changed={model !== base}
      selected={selected}
      onSelect={setSelected}
      onLoad={load}
      onOther={onOther}
      onReset={reset}
    />
  )
  const trainPanel = (
    <Train
      model={model}
      rounds={rounds}
      training={training}
      error={trainError}
      onTraining={(on) => { setTrainError(''); setTraining(on) }}
      onOne={() => trainStep(model, false)}
    />
  )
  const editor = selected && (
    <WeightEditor model={model} cell={selected} onChange={(v) => setModel((m) => setWeight(m, selected, v))} onClose={() => setSelected(null)} />
  )

  const choose = (id: string) => {
    const found = presets.find((m) => m.id === id)
    shell.setSetup(false)
    shell.setPart(0)
    if (found) load(found)
    else onLesson(id)
  }
  const sides = {
    shell,
    families,
    machine: <MachinePicker model={model} base={base.id} onChoose={choose} onLoad={(m) => { shell.setPart(0); if ('kind' in m) onOther(m); else load(m) }} />,
    setup: (
      <Setup
        model={model}
        base={base.id}
        changed={model !== base}
        families={families}
        onChoose={choose}
        onLoad={(m) => { shell.setPart(0); if ('kind' in m) onOther(m); else load(m) }}
        onReset={reset}
      />
    ),
    flow: cardFlow(model, seen, picked),
  }
  const letters = Array.from(model.alphabet).map(show)
  const change1 = (set: 'clue' | 'answer') => (row: number, col: number, v: number) => setModel((m) => setWeight(m, { set, row, col }, v))
  const putBack = model !== base ? reset : undefined

  if (shell.view === 'start') {
    return (
      <Start
        {...sides}
        onJump={(key) => {
          shell.setPart(['all-clue', ...(model.answer ? ['all-answer'] : []), 'letters', 'cards', 'pool', 'scores', 'shares', 'pick'].indexOf(key))
          goView('walk')
        }}
        label="Type a few letters."
        value={text}
        onChange={(t) => { setWriting(false); setText(tidy(model, t)) }}
        onEnter={() => accept(forward.guess)}
        mirror={Array.from(text).map((ch, i) => (clue.used.has(i) ? <span key={i} className={css.boxed}>{ch}</span> : ch))}
        ghost={show(model.alphabet[forward.guess])}
        guesses={forward.shares.map((share, i) => ({ name: show(model.alphabet[i]), share }))}
        onPick={(i) => accept(i)}
        missing={missingLetters(Array.from(model.alphabet), (missing) =>
          base.id.startsWith('worksheet') && model.alphabet === base.alphabet
            ? 'the worked example keeps only a few letters, to stay small'
            : model.text && missing.every((c) => !model.text?.includes(c))
              ? model !== base && model.alphabet !== base.alphabet
                ? 'the text of this machine never uses them'
                : /-start$|^stage2/.test(base.id)
                  ? 'the story its letters come from never uses them'
                  : 'the story this machine learned from never used them'
              : 'the list of letters of this machine leaves them out'
        )}
        warn={clue.unknown.length > 0 && <p className={css.warn}>This machine has no card for {clue.unknown.map((c) => `'${show(c)}'`).join(', ')}, so it skips it.</p>}
        onGo={() => { shell.setPart(0); goView('walk') }}
      />
    )
  }

  const parts = cardParts({
    model,
    clue,
    forward: seen,
    answer: answerIndex,
    open: (id, phase) => {
      setBent(null)
      setWhole(false)
      setDebugging(true)
      dbg.openStep(id, phase)
    },
    onAdd: () => { accept(picked); shell.setPart(0) },
    onAnswer: (j) => answerWith(j < 0 ? null : model.alphabet[j]),
    picked,
    onPick: (letter) => setForced({ letter, stamp }),
    onCard: change1('clue'),
    onAnswerCard: change1(model.answer ? 'answer' : 'clue'),
    onReset: putBack,
    onPool: (d, v) => setBent({ pool: seen.pool.map((x, i) => (i === d ? v : x)), stamp }),
    bent: !!pool,
    onStraight: () => setBent(null),
  })
  const key = parts[Math.min(shell.part, parts.length - 1)].key
  // the weights this part uses come first
  const answers = key === 'scores' || key === 'shares' || key === 'pick'
  const sets: ('clue' | 'answer')[] = !model.answer ? ['clue'] : answers ? ['answer', 'clue'] : ['clue', 'answer']
  return (
    <Walk
      {...sides}
      shell={{ ...shell, setView: goView }}
      parts={parts}
      sheet={debugging ? debuggerPanel : null}
      onSheetClose={closeSheet}
      drawer={
        <>
          {weightsPanel(
            <>
              {sets.map((set) => (
                <Editor
                  key={`${base.id} ${set}`}
                  title={!model.answer ? 'Cards, every letter' : set === 'clue' ? 'Clue cards, every letter' : 'Answer cards, every letter'}
                  names={letters}
                  rows={set === 'answer' && model.answer ? model.answer : model.clue}
                  first={set === 'clue' ? forward.ids[forward.ids.length - 1] : forward.guess}
                  onChange={change1(set)}
                  onReset={putBack}
                />
              ))}
            </>
          )}
          {model.clue[0].length === 2 && (
            <details>
              <summary className={css.note}>Map of the cards</summary>
              <CardMap model={model} forward={forward} hover={hover} onHover={setHover} onModel={setModel} />
            </details>
          )}
          <details>
            <summary className={css.note}>Train the machine</summary>
            {trainPanel}
          </details>
          {editor}
        </>
      }
    />
  )
}
