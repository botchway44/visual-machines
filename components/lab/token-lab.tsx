'use client'

import { useEffect, useMemo, useState } from 'react'
import { Debugger } from './debugger'
import { AnyModel, keepUpload, keptTraining } from './files'
import { boxed } from './boxed'
import { ArchitectureButton } from './diagram-button'
import { TokenWeights } from './token-weights'
import { tokenParts } from './token-parts'
import { tokenFlow } from './flow'
import { NewTrainingButton } from './new-training'
import { useLibrary } from './library-context'
import { MachinePicker, Setup } from './setup'
import { TrainWalk } from './train-walk'
import { Editor } from './stage'
import { missingLetters, Shell, Start, Walk } from './walk'
import { readPlace } from '@/lib/place'
import { forwardTokens, idOf, readClue, traceTokens } from '@/lib/tokens'
import type { Model, TokenModel } from '@/lib/types'
import { useDebugger } from './use-debugger'
import { rescore, show } from '@/lib/util'
import css from './lab.module.css'

type Props = { initial: TokenModel | null; /** `initial` was just made by the reader: open its training at once */ fresh?: boolean; onCards: (model: Model) => void; shell: Shell; lesson: string | null; onLesson: (id: string) => void }

/** Lower case the typed text when the machine knows no capital letters. */
const tidy = (model: TokenModel, text: string) => (model.tokens.every((t) => t === t.toLowerCase()) ? text.toLowerCase() : text)

export function join(model: TokenModel, text: string, id: number): string {
  const token = model.tokens[id]
  return model.unit === 'word' && text && !/\s$/.test(text) ? `${text} ${token}` : text + token
}

/** what stands in the box when a machine is opened: never nothing that it reads */
const opening = (model: TokenModel) => (readClue(model, model.start).typed ? model.start : model.tokens.find((t) => /\w/.test(t)) ?? model.tokens[0])

export function TokenLab({ initial, fresh, onCards, shell, lesson, onLesson }: Props) {
  const { tokens: released, opens } = useLibrary()
  const start = initial ?? released.find((m) => m.id === (lesson ?? opens)) ?? released[0]
  const [model, setModel] = useState<TokenModel>(start)
  const [base, setBase] = useState<TokenModel>(start)
  const [text, setText] = useState(() => opening(start))
  const [debugging, setDebugging] = useState(false)
  const [answer, setAnswer] = useState<string | null>(null)
  // the place of the asking letter or word, when a calculation is not about the last one
  const [upto, setUpto] = useState<number | null>(null)
  const [ready, setReady] = useState(false)
  const [room, setRoom] = useState(!!fresh) // the training room is open

  const clue = useMemo(() => readClue(model, text), [model, text])
  const forward = useMemo(() => forwardTokens(model, clue.ids), [model, clue.ids])
  const answerIndex = answer === null ? -1 : model.tokens.indexOf(answer)
  const steps = useMemo(
    () => (debugging ? traceTokens(model, upto === null ? clue.ids : clue.ids.slice(0, upto + 1), answerIndex < 0 ? undefined : answerIndex) : null),
    [debugging, model, clue.ids, answerIndex, upto]
  )
  const dbg = useDebugger(steps)

  const load = (next: AnyModel) => {
    if (!('kind' in next)) return onCards(next)
    setModel(next)
    setBase(next)
    setText(opening(next))
    setAnswer(null)
    dbg.restart()
  }

  useEffect(() => {
    if (!initial && !lesson) {
      const q = new URLSearchParams(window.location.search)
      const found = released.find((m) => m.id === q.get('model'))
      const t = q.get('text')
      if (found) {
        setModel(found)
        setBase(found)
        const typed = t === null ? '' : tidy(found, t.slice(0, 300))
        setText(readClue(found, typed).typed ? typed : opening(found))
      }
      if (readPlace()?.id === (found ?? model).id) setRoom(true)
    }
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    const t = setTimeout(() => {
      const q = new URLSearchParams()
      // a loaded file has no address of its own
      if (released.some((m) => m.id === base.id)) {
        q.set('model', base.id)
        q.set('text', text.slice(-80))
      }
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${q.size ? `?${q}` : ''}`)
    }, 400)
    return () => clearTimeout(t)
  }, [ready, base.id, text])

  const accept = (id: number) => {
    setText((t) => join(model, t, id))
  }


  const focusDebugger = () => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document.getElementById('pg-debug')?.scrollIntoView({ block: 'start' })
        document.getElementById('pg-step')?.focus({ preventScroll: true })
      })
    )
  }

  // Things the reader bends by hand. They are dropped when the machine or clue changes.
  const stamp = useMemo(() => ({}), [model, clue.ids])
  const [bent, setBent] = useState<{ final: number[]; stamp: object } | null>(null)
  const [forced, setForced] = useState<{ id: number; stamp: object } | null>(null)
  const final = bent && bent.stamp === stamp ? bent.final : null
  const seen = useMemo(() => (final ? { ...forward, final, ...rescore(model.answers, final) } : forward), [final, forward, model])
  const picked = forced && forced.stamp === stamp ? forced.id : seen.guess

  const closeSheet = () => {
    dbg.restart()
    setDebugging(false)
    setUpto(null)
  }
  const goView = (view: Shell['view']) => {
    closeSheet()
    shell.setView(view)
  }
  const debuggerPanel = (
    <Debugger
      vocab={model.tokens}
      dbg={dbg}
      open={debugging}
      round={null}
      guess={forward.guess}
      answer={answerIndex < 0 ? null : answer}
      change={null}
      pickNote={`Pick the right ${model.unit} to see how wrong the machine is (the loss).${model.training ? ' To see it learn from practice, press Watch it train on the first screen.' : ''}`}
      onOpen={() => {
        setDebugging(true)
        focusDebugger()
      }}
      onClose={closeSheet}
      onAnswer={(a) => setAnswer(a === null || idOf(model, a) < 0 ? null : model.tokens[idOf(model, a)])}
      onKeep={() => {}}
      onUndo={() => {}}
    />
  )
  const weightsPanel = (start?: string) => (
    <TokenWeights
      key={`${base.id} ${start ?? ''}`}
      start={start}
      model={model}
      models={released}
      changed={model !== base}
      onChange={setModel}
      onLoad={load}
      onReset={() => setModel(base)}
    />
  )

  const choose = (id: string) => {
    const found = released.find((m) => m.id === id)
    shell.setSetup(false)
    shell.setPart(0)
    if (found) load(found)
    else onLesson(id)
  }
  const sides = {
    shell,
    machine: <MachinePicker model={model} base={base.id} onChoose={choose} onLoad={(m) => { shell.setPart(0); load(m) }} />,
    setup: (
      <Setup
        model={model}
        base={base.id}
        changed={model !== base}
        onChoose={choose}
        onLoad={(m) => { shell.setPart(0); load(m) }}
        onReset={() => setModel(base)}
      />
    ),
    flow: tokenFlow(model, seen, picked),
  }

  // Every table of weights can be changed, one row at a time.
  const putBack = model !== base ? () => setModel(base) : undefined
  const tokenNames = model.tokens.map(show)
  const counted = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1))
  const put = (table: number[][], row: number, col: number, v: number) => table.map((r, i) => (i === row ? r.map((x, d) => (d === col ? v : x)) : r))
  const gridNote = 'Pick a row of the grid, then drag a number, or press it and type.'
  const editor = (what: string, b = 0) => {
    const block = model.blocks[b]
    const inBlock = model.blocks.length > 1 ? ` (block ${b + 1})` : ''
    const setBlock = (m: TokenModel, part: object) => ({ ...m, blocks: m.blocks.map((x, i) => (i === b ? { ...x, ...part } : x)) })
    const one = (title: string, names: string[], rows: number[][], next: (m: TokenModel, row: number, col: number, v: number) => TokenModel, first = 0, note?: string) => (
      <Editor key={`${base.id} ${title}`} title={title} note={note} names={names} rows={rows} first={first} onReset={putBack} onChange={(r, c, v) => setModel((m) => next(m, r, c, v))} />
    )
    const lastId = clue.ids[clue.ids.length - 1]
    if (what === 'cards')
      return one(`Change any ${model.unit} card`, tokenNames, model.cards, (m, r, c, v) => ({ ...m, cards: put(m.cards, r, c, v) }), lastId)
    if (what === 'places' && model.places)
      return one('Change any place card', counted(model.window), model.places, (m, r, c, v) => ({ ...m, places: put(m.places!, r, c, v) }))
    if (what === 'answers')
      return one('Change any answer card', tokenNames, model.answers, (m, r, c, v) => ({ ...m, answers: put(m.answers, r, c, v) }), forward.guess)
    if (what === 'ask' || what === 'label' || what === 'content')
      return one(`Change the ${what} grid${inBlock}`, counted(block[what].length), block[what], (m, r, c, v) => setBlock(m, { [what]: put(m.blocks[b][what], r, c, v) }), 0, gridNote)
    if (what.startsWith('think') && block.think) {
      const g = Number(what.slice(5))
      return one(`Change think grid ${g + 1}${inBlock}`, counted(block.think[g].length), block.think[g], (m, r, c, v) => setBlock(m, { think: m.blocks[b].think!.map((x, i) => (i === g ? put(x, r, c, v) : x)) }), 0, gridNote)
    }
    return null
  }

  if (room) {
    return (
      <TrainWalk
        model={model}
        text={text}
        onKeep={(trained) => { if ('kind' in trained) { setModel(trained); keepUpload(trained) } setRoom(false) }}
        onClose={(left) => {
          if (left && 'kind' in left.trained && keptTraining(left)) setModel(left.trained)
          setRoom(false)
        }}
      />
    )
  }

  if (shell.view === 'start') {
    const next = model.tokens[forward.guess]
    return (
      <Start
        {...sides}
        learn={
          <ArchitectureButton model={model}>
            {model.training && <button type="button" onClick={() => setRoom(true)}>Watch it train</button>}
            <NewTrainingButton />
          </ArchitectureButton>
        }
        onJump={(key) => {
          const keys = ['ids', 'cards', ...model.blocks.flatMap((block, b) => [`b${b + 1}-look`, `b${b + 1}-mix`, ...(block.add ? [`b${b + 1}-add`] : []), ...(block.think ? [`b${b + 1}-think`] : [])]), 'scores', 'shares', 'pick']
          shell.setPart(Math.max(0, keys.indexOf(key)))
          goView('walk')
        }}
        label={`Type a few ${model.unit}s.`}
        value={text}
        onChange={(t) => { setText(tidy(model, t)) }}
        onEnter={() => accept(forward.guess)}
        mirror={boxed(model, text)}
        scores={forward.scores}
        ghost={model.unit === 'word' ? `${text && !/\s$/.test(text) ? ' ' : ''}${next}` : show(next)}
        guesses={forward.shares.map((share, i) => ({ name: show(model.tokens[i]), share }))}
        onPick={(i) => accept(i)}
        missing={model.unit === 'word' ? null : missingLetters(model.tokens, () =>
          released.some((m) => m.id === base.id)
            ? (base as { unused?: string }).unused ?? 'the story this machine learned from never used them'
            : 'the list of letters of this machine leaves them out'
        )}
        warn={clue.unknown.length > 0 && <p className={css.warn}>This machine has no card for {clue.unknown.slice(0, 8).map((c) => `'${show(c)}'`).join(', ')}, so it skips it.</p>}
        onGo={() => { shell.setPart(0); goView('walk') }}
      />
    )
  }

  const parts = tokenParts({
    model,
    forward: seen,
    answer: answerIndex,
    open: (id, phase, place) => {
      setBent(null)
      setUpto(place === undefined || place === clue.ids.length - 1 ? null : place)
      setDebugging(true)
      dbg.openStep(id, phase)
    },
    onAdd: () => { accept(picked); shell.setPart(0) },
    onAnswer: (j) => setAnswer(j < 0 ? null : model.tokens[j]),
    picked,
    onPick: (id) => setForced({ id, stamp }),
    onCard: (row, col, v) => setModel((m) => ({ ...m, cards: m.cards.map((c, i) => (i === row ? c.map((x, d) => (d === col ? v : x)) : c)) })),
    onFinal: (d, v) => setBent({ final: seen.final.map((x, i) => (i === d ? v : x)), stamp }),
    bent: !!final,
    onStraight: () => setBent(null),
    editor,
    onAnswerCard: (row, col, v) => setModel((m) => ({ ...m, answers: put(m.answers, row, col, v) })),
  })
  // the table of weights this part uses
  const [block, what] = parts[Math.min(shell.part, parts.length - 1)].key.split('-')
  const b = Number(block.slice(1)) - 1
  const table = what
    ? { look: `${b}-ask`, mix: `${b}-content`, add: `${b}-content`, think: `${b}-think0` }[what]
    : block === 'cards' || block === 'ids' ? 'cards' : 'answers'
  return (
    <Walk
      {...sides}
      shell={{ ...shell, setView: goView }}
      parts={parts}
      sheet={debugging ? debuggerPanel : null}
      onSheetClose={closeSheet}
      drawer={weightsPanel(table)}
    />
  )
}
