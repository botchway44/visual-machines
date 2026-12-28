'use client'

import { tokensOf, unitOf } from '@/lib/vocab'
import { CardName, Vocabulary } from './card-name'
import { walkCode } from '@/lib/code'
import { ReactNode, useEffect, useMemo, useState } from 'react'
import { CardMap } from './card-map'
import { cardParts } from './card-parts'
import { ArchitectureButton } from './diagram-button'
import { cardFlow } from './flow'
import { NewTrainingButton } from './new-training'
import { firstWords, madeHere } from '@/lib/new-machine'
import { readPlace } from '@/lib/place'
import { uploads } from './files'
import { MachinePicker, Setup } from './setup'
import { Editor } from './stage'
import { Change, Debugger } from './debugger'
import { engine, prepareClue, traceQuestions } from '@/lib/engine'
import { useLibrary } from './library-context'
import { Round, Train } from './train'
import { TrainWalk } from './train-walk'
import type { Model, TokenModel } from '@/lib/types'
import { useDebugger } from './use-debugger'
import { Cell, known, makeClue, rescore, setWeight, show, tidy, answerCards } from '@/lib/util'
import { missingLetters, Shell, Start, Walk } from './walk'
import { WeightEditor, Weights } from './weights'
import css from './lab.module.css'

// Start with the trained 8-number machine, and invite the reader to a 2-number one later.

/** the round each machine of the reader's own has been trained to */
const learned = new Map<string, number>()

type Props = {
  /** a file that was loaded while the other family was on screen */
  initial: Model | null
  /** `initial` was just made by the reader: open its training at once */
  fresh?: boolean
  onOther: (model: TokenModel) => void
  shell: Shell
  /** a lesson's machine of the other family was chosen */
  onLesson: (id: string) => void
}

export function CardLab({ initial, fresh, onOther, shell, onLesson }: Props) {
  const { cards, lessons, series, starters, start: first } = useLibrary()
  const [model, setModel] = useState<Model>(initial ?? first)
  const [base, setBase] = useState<Model>(initial ?? first) // what "reset" goes back to
  const [text, setText] = useState((initial ?? first).start ?? (fresh && initial?.text ? firstWords(initial.text) : 'the '))
  const [hover, setHover] = useState<number | null>(null)
  const [selected, setSelected] = useState<Cell | null>(null)
  const [debugging, setDebugging] = useState(false)
  const [answer, setAnswer] = useState<string | null>(null)
  const [kept, setKept] = useState<{ before: Model; after: Model; change: Change } | null>(null)
  const [whole, setWhole] = useState(false) // step through a whole training round (worksheets)
  const [training, setTraining] = useState(false)
  const [rounds, setRounds] = useState<Round[]>([])
  const [trainError, setTrainError] = useState('')
  const [room, setRoom] = useState(!!fresh) // the training room is open
  const [ready, setReady] = useState(false)

  const unit = unitOf(model)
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
    setModel(next)
    setBase(next)
    setSelected(null)
    setRounds([])
    setTrainError('')
    setKept(null)
    setAnswer(null)
    setWhole(false)
    setHover(null)
    // what was typed for one machine means nothing to one with other cards, if either has its own beginning
    setText((t) => next.start ?? (model.start ? 'the ' : tidy(next, t)))
  }

  // Read the machine and the clue from the address, once.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const found = initial ? undefined : cards.find((m) => m.id === q.get('model'))
    if (found) {
      setModel(found)
      setBase(found)
      if (found.start) setText(found.start)
    }
    const t = q.get('text')
    if (t !== null) setText(tidy(found ?? first, t.slice(0, 200)))
    if (readPlace()?.id === (found ?? initial ?? first).id) setRoom(true)
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => {
      const q = new URLSearchParams()
      if (cards.some((m) => m.id === model.id)) q.set('model', model.id)
      q.set('text', text.slice(-40))
      window.history.replaceState(window.history.state, '', `${window.location.pathname}?${q}`)
    }, 400)
    return () => clearTimeout(t)
  }, [ready, model.id, text])

  const accept = (letter: number) => {
    setText((t) => t + model.alphabet[letter])
  }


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


  // Bring the debugger into view and give it the keyboard, so the arrow keys work at once.
  const focusDebugger = () => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document.getElementById('pg-debug')?.scrollIntoView({ block: 'start' })
        document.getElementById('pg-step')?.focus({ preventScroll: true })
      })
    )
  }


  /** the list has the reader's own machine as it was last trained */
  const keepMade = (trained: Model) => {
    const at = uploads.findIndex((m) => m.id === trained.id)
    if (at >= 0 && madeHere(trained.id)) uploads[at] = trained
  }

  const reset = () => {
    setTraining(false)
    setModel(base)
    setRounds([])
    setTrainError('')
    setKept(null)
  }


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
      names={tokensOf(model)}
      pickNote={model.things ? `Pick the right ${unit.one} to see how wrong the machine is, and how it would learn.` : undefined}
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
      models={cards}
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
    const found = cards.find((m) => m.id === id)
    shell.setSetup(false)
    shell.setPart(0)
    if (found) load(found)
    else onLesson(id)
  }
  const sides = {
    shell,
    machine: <MachinePicker model={model} base={base.id} onChoose={choose} onLoad={(m) => { shell.setPart(0); if ('kind' in m) onOther(m); else load(m) }} />,
    setup: (
      <Setup
        model={model}
        base={base.id}
        changed={model !== base}
        onChoose={choose}
        onLoad={(m) => { shell.setPart(0); if ('kind' in m) onOther(m); else load(m) }}
        onReset={reset}
      />
    ),
    flow: cardFlow(model, seen, picked),
  }
  const names = tokensOf(model)
  const change1 = (set: 'clue' | 'answer') => (row: number, col: number, v: number) => setModel((m) => setWeight(m, { set, row, col }, v))
  const putBack = model !== base ? reset : undefined

  // the lesson this machine comes from; a reader's own file has none
  const lesson = lessons.find((l) => l.machines.some((m) => m.id === base.id))
  const link = (href: string, name: string) => <a className={css.link} href={href} target="_blank" rel="noreferrer">{name}<span className={css.srOnly}> (opens in a new tab)</span></a>
  const trainable = !!(model.questions?.length || (model.text && model.text.length > model.context))
  const learn = (
    <>
      <ArchitectureButton model={model}>
        {trainable && <button type="button" onClick={() => setRoom(true)}>Watch it train</button>}
        <NewTrainingButton />
      </ArchitectureButton>
      {starters.filter((m) => m.id !== base.id).map((m) => (
        <p key={m.id} className={css.note}>Or try one made to play with: <button type="button" className={css.link} onClick={() => choose(m.id)}>{m.name}</button></p>
      ))}
      {lesson?.href && series && (
        <p className={css.note}>
          New to this? It is easier with the lesson: {link(lesson.href, lesson.lesson)}, part of the {link(series.href, `${series.name} series`)}.
        </p>
      )}
    </>
  )

  // every screen names the cards as this machine does
  const inWords = (screen: ReactNode) => <Vocabulary of={model}>{screen}</Vocabulary>

  if (room) {
    return inWords(
      <TrainWalk
        model={model}
        text={clue.letters}
        onKeep={(trained) => { if (!('kind' in trained)) { setModel(trained); keepMade(trained) } setRoom(false) }}
        onClose={(left) => {
          // a machine the reader made comes back as they left it, not as random as it began; an earlier round
          // that was only looked at again does not undo a later one
          if (left && !('kind' in left.trained) && madeHere(left.trained.id) && (!left.random || left.round >= (learned.get(left.trained.id) ?? 0))) {
            if (left.random) learned.set(left.trained.id, left.round)
            setModel(left.trained)
            keepMade(left.trained)
          }
          setRoom(false)
        }}
      />
    )
  }

  if (shell.view === 'start') {
    return inWords(
      <Start
        {...sides}
        learn={learn}
        onJump={(key) => {
          shell.setPart(['all-clue', ...(model.answer ? ['all-answer'] : []), 'letters', 'cards', 'pool', 'scores', 'shares', 'pick'].indexOf(key))
          goView('walk')
        }}
        label={model.things ? `Tap a few ${unit.many}.` : 'Type a few letters.'}
        choices={model.things && tokensOf(model).map((name, i) => ({ ch: model.alphabet[i], name }))}
        value={text}
        onChange={(t) => { setText(tidy(model, t)) }}
        onEnter={() => accept(forward.guess)}
        mirror={model.things
          // a row of things shows the last few tapped
          ? Array.from(text, (ch, i) => <span key={i} className={clue.used.has(i) ? css.boxed : undefined}><CardName t={tokensOf(model)[model.alphabet.indexOf(ch)] ?? ch} /></span>).slice(-12)
          : Array.from(text).map((ch, i) => (clue.used.has(i) ? <span key={i} className={css.boxed}>{ch}</span> : ch))}
        ghost={<CardName t={tokensOf(model)[forward.guess]} />}
        scores={forward.scores}
        guesses={forward.shares.map((share, i) => ({ name: tokensOf(model)[i], share }))}
        onPick={(i) => accept(i)}
        missing={model.things ? null : missingLetters(Array.from(model.alphabet), (missing) =>
          (base as { unused?: string }).unused && model.alphabet === base.alphabet
            ? (base as { unused?: string }).unused!
            : model.text && missing.every((c) => !model.text?.includes(c))
              ? model !== base && model.alphabet !== base.alphabet
                ? 'the text of this machine never uses them'
                : 'the story this machine learned from never used them'
              : 'the list of letters of this machine leaves them out'
        )}
        warn={clue.unknown.length > 0 && <p className={css.warn}>This machine has no card for {clue.unknown.map((c) => `'${show(c)}'`).join(', ')}, so it skips it.</p>}
        onGo={() => { shell.setPart(0); goView('walk') }}
      />
    )
  }

  const built = cardParts({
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
  // the Python is only shown while the screen still has the numbers it gives
  const parts = model === base && !pool ? built.map((p) => ({ ...p, code: walkCode(model, p.key, clue.letters) })) : built
  const key = parts[Math.min(shell.part, parts.length - 1)].key
  // the weights this part uses come first
  const answers = key === 'scores' || key === 'shares' || key === 'pick'
  const sets: ('clue' | 'answer')[] = !model.answer ? ['clue'] : answers ? ['answer', 'clue'] : ['clue', 'answer']
  return inWords(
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
                  title={`${!model.answer ? 'Cards' : set === 'clue' ? 'Clue cards' : 'Answer cards'}, every ${unit.one}`}
                  names={names}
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
