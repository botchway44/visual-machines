'use client'

// Which machine is on screen: a lesson's, or the reader's own file.

import { KeyboardEvent, useEffect, useRef, useState } from 'react'
import { AnyModel, Files, GuideLink, readWeights, uploads } from './files'
import { useLibrary } from './library-context'
import { Architecture } from './architecture'
import { ModelInfo } from './model-info'
import { openNewTraining } from './new-training'
import { megabytes, openReady, ReadyModel, readyModels } from '@/lib/ready'
import { forgetReal, keptReals, openReal, RealFiles } from '@/lib/real-store'
import css from './lab.module.css'

type Props = {
  model: AnyModel
  /** the preset it started from, if it is one */
  base: string
  changed: boolean
  /** the switch between the kinds of machine, when there is more than one */
  onChoose: (id: string) => void
  onLoad: (model: AnyModel) => void
  onReset: () => void
}

const CARD_SHAPE = `{
  "id": "mine", "name": "My cards", "about": "One sentence.",
  "alphabet": " thecd",      // one character for each card
  "context": 4,              // how many letters it reads
  "pooling": "average",      // or "join"
  "clue": [[0.1, -0.2], ...],   // one row for each letter
  "answer": [[0.3, 0.4], ...],  // or null: one card does both jobs
  "step": 1.5,
  "text": "he etched the deed"  // for training (not needed)
}`

const TOKEN_SHAPE = `{
  "kind": "transformer", "version": 1,
  "id", "name", "about", "start",
  "unit": "letter" or "word",
  "tokens": [V], "window": W, "heads": H,
  "mask", "everyAsks", "divide": true or false,
  "cards": V×D, "places": W×D or null, "answers": V×D,
  "blocks": [{ "ask", "label", "content": D×D, "add": true,
    "norms": [{scale, shift}, {scale, shift}] or null,
    "think": [D×K, K×D] or null }],
  "lastNorm": {scale, shift} or null,
  "training": { "rounds", "seed", "step", "batch",   // not needed
    "method": "plain" or "adam",
    "text": "..." or "lines": ["...", ...],
    "then": [{ "rounds", "step", "text" or "lines" }],   // later stages, not needed
    "test": [{ "name", "text" or "lines" }] }          // never practised, not needed
}`

const ONLY_THESE = 'For now only our own .json machines and safetensors or pytorch_model.bin models with a recipe can be used here.'

/** which machines the list shows */
const FROM = { all: 'All', ours: 'Ours', yours: 'Yours', hf: 'Hugging Face' }
type From = keyof typeof FROM

/** The dropdown in the header: each lesson's machines first, then the reader's own, then ready ones to fetch.
 *  It can be searched, or cut down to one of the three. */
export function MachinePicker({ model, base, onChoose, onLoad }: Pick<Props, 'model' | 'base' | 'onChoose' | 'onLoad'>) {
  const { lessons, tokens } = useLibrary()
  const [open, setOpen] = useState(false)
  const [wrong, setWrong] = useState('')
  const [query, setQuery] = useState('')
  const [from, setFrom] = useState<From>('all')
  const chooser = useRef<HTMLInputElement>(null)
  const [reals, setReals] = useState<RealFiles[]>([])
  const look = () => keptReals().then(setReals, () => setReals([]))
  // known before the list is opened, so it opens in the right place
  useEffect(() => { look() }, [open])
  const [ready, setReady] = useState<ReadyModel[]>([])
  const [made, setMade] = useState<ReadyModel | null>(null) // whose architecture is open
  useEffect(() => { readyModels().then(setReady, () => {}) }, [])
  const upload = async (files: File[]) => {
    const file = files[0]
    if (!file) return
    // a real model comes as three files, and has its own screen
    const isWeights = (f: File) => f.name.endsWith('.safetensors') || f.name.endsWith('.bin')
    if (files.some(isWeights)) {
      const named = (name: string) => files.find((f) => f.name === name)
      const [weights, words, config, recipe] = [files.find(isWeights), named('tokenizer.json'), named('config.json'), named('recipe.json')]
      if (!weights || !words || !config) return setWrong('Choose all three files together: the weights (.safetensors or .bin), tokenizer.json and config.json.')
      setWrong('')
      setOpen(false)
      // named after its size, since these files are all called model.safetensors
      const base = `Downloaded model, ${(weights.size / 4e6).toFixed(1)} million weights`
      // the same files again keep their name; different ones never replace an earlier model
      const same = (r: RealFiles) => r.weights.size === weights.size && r.weights.lastModified === weights.lastModified && r.recipe?.size === recipe?.size
      let name = reals.find(same)?.name ?? base
      for (let n = 2; reals.some((r) => r.name === name && !same(r)); n++) name = `${base} (${n})`
      // it is kept once it has loaded
      openReal({ name, weights, words, config, recipe })
      return
    }
    if (!file.name.endsWith('.json')) return setWrong(ONLY_THESE)
    const got = readWeights(await file.text().catch(() => ''), tokens.length > 0, lessons.flatMap((l) => l.machines.map((m) => m.id)))
    if (typeof got === 'string') return setWrong(got)
    setWrong('')
    setOpen(false)
    button()?.focus()
    onLoad(got)
  }
  const box = useRef<HTMLDivElement>(null)
  const button = () => box.current?.querySelector<HTMLButtonElement>(`.${css.pickerButton}`)
  const options = () => Array.from(box.current?.querySelectorAll<HTMLButtonElement>('[data-option]') ?? [])

  const current = () => options().find((o) => o.getAttribute('aria-current') === 'true')
  const search = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setFrom('all')
    // ready to search, with the machine that is on screen in sight
    search.current?.focus({ preventScroll: true })
    current()?.scrollIntoView({ block: 'nearest' })
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
    }
  }, [open])

  const key = (e: KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setOpen(true)
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
      button()?.focus()
      return
    }
    const typing = e.target === search.current
    // in the search box, Enter takes the first machine found, and the other keys move the caret
    if (typing && e.key === 'Enter') {
      e.preventDefault()
      if (query.trim()) options()[0]?.click()
      return
    }
    if (typing && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const list = options()
    const at = list.indexOf(document.activeElement as HTMLButtonElement)
    // the way down from the search box starts at the machine that is on screen
    const on = current()
    const to = { ArrowDown: at < 0 && on && !query ? list.indexOf(on) : at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key]
    // the arrows move in this list only, never the walk-through behind it
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') e.preventDefault()
    if (to === undefined) return
    e.preventDefault()
    list[(to + list.length) % list.length]?.focus()
  }

  const option = (value: string, name: string, line: string, pick: () => void) => (
    <li key={value}>
      <button
        type="button"
        data-option=""
        aria-current={value === base ? 'true' : undefined}
        onClick={() => { setOpen(false); button()?.focus(); pick() }}
      >
        <b>{name}</b>
        <span>{line}</span>
      </button>
    </li>
  )

  const sought = query.trim().toLowerCase()
  const shows = (kind: From) => from === 'all' || from === kind
  const found = (...words: string[]) => !sought || words.join(' ').toLowerCase().includes(sought)
  const ours = shows('ours') ? lessons.map((l, i) => ({ ...l, n: i + 1, machines: l.machines.filter((m) => found(m.name, m.line, l.lesson)) })).filter((l) => l.machines.length) : []
  const mine = shows('yours') ? uploads.filter((m) => found(m.name, m.about)) : []
  const kept = shows('yours') ? reals.filter((r) => found(r.name)) : []
  const hub = shows('hf') ? ready.filter((r) => found(r.name, r.licence)) : []
  // the ways to add a machine are not something to search for
  const adding = shows('yours') && !sought
  const nothing = !adding && !ours.length && !mine.length && !kept.length && !hub.length

  return (
    <div className={css.picker} ref={box} onKeyDown={key}>
      <button type="button" className={css.pickerButton} aria-expanded={open} aria-controls={open ? 'pg-machines' : undefined} onClick={() => setOpen(!open)}>
        <span className={css.muted}>machine</span>
        <b>{model.name}</b>
        <svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg>
      </button>
      <input
        ref={chooser}
        type="file"
        multiple
        hidden
        onChange={(e) => { upload(Array.from(e.target.files ?? [])); e.target.value = '' }}
      />
      {open && (
        <div className={`${css.pickerList} ${css.pickerFind}`} id="pg-machines" data-scroll>
          <div className={css.pickerTop}>
            <input ref={search} type="search" value={query} placeholder="Search machines" aria-label="Search machines" autoComplete="off" spellCheck={false} onChange={(e) => setQuery(e.target.value)} />
            <div className={css.seg} role="group" aria-label="Which machines to show">
              {(Object.keys(FROM) as From[]).map((k) => <button key={k} type="button" aria-pressed={from === k} onClick={() => setFrom(k)}>{FROM[k]}</button>)}
            </div>
          </div>
          <div className={css.pickerScroll}>
            {ours.map((l) => (
              <section key={l.lesson}>
                <h3><span>{l.n}</span>{l.lesson}</h3>
                <ul>{l.machines.map((m) => option(m.id, m.name, m.line, () => onChoose(m.id)))}</ul>
              </section>
            ))}
            {(adding || mine.length > 0 || kept.length > 0) && (
              <section>
                <h3>Your own machines</h3>
                <ul>
                  {kept.map((r) => (
                    <li key={r.name} className={css.pickerReal}>
                      <button type="button" data-option="" onClick={() => { setOpen(false); openReal(r) }}>
                        <b>{r.name}</b>
                        <span>A real model, on its own screen.</span>
                      </button>
                      <button type="button" className={css.pickerForget} aria-label={`Remove ${r.name}`} title="Remove from this browser" onClick={() => forgetReal(r.name).then(look)}>×</button>
                    </li>
                  ))}
                  {mine.map((m) => option(m.id, m.name, m.about, () => onLoad(m)))}
                </ul>
                {adding && <>
                  <button type="button" data-option="" className={css.pickerUpload} onClick={() => { setOpen(false); button()?.focus(); openNewTraining() }}>
                    <b>Start a new training</b>
                    <span>Choose the sizes and the text, and watch your own machine learn.</span>
                  </button>
                  <button type="button" data-option="" className={css.pickerUpload} onClick={() => chooser.current?.click()}>
                    <b>Upload your own weights</b>
                    <span>Our own .json machines, or a model’s three files (recipes for GPT-2, GPT-Neo and Gemma 3 are built in). They stay in your browser.</span>
                  </button>
                  <GuideLink className={css.pickerHelp} />
                </>}
              </section>
            )}
            {hub.length > 0 && (
              <section>
                <h3>Ready to try, from Hugging Face</h3>
                <ul>
                  {hub.map((r) => {
                    // one fetched before is still in this browser, and is not fetched again
                    const had = reals.find((k) => k.name === r.name)
                    return (
                      <li key={r.name} className={css.pickerReal}>
                        <button type="button" data-option="" onClick={() => { setOpen(false); button()?.focus(); if (had) openReal(had); else openReady(r) }}>
                          <b>{r.name}</b>
                          <span>{`${r.licence} · ${had ? 'in this browser' : megabytes(r.size)}${r.untested ? ' · untested' : ''}`}</span>
                        </button>
                        <button type="button" className={css.pickerForget} aria-label={`What ${r.name} is made of`} title="What it is made of" onClick={() => { setOpen(false); setMade(r) }}>ⓘ</button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}
            {nothing && <p className={css.note} role="status">{sought ? `No machine matches “${query.trim()}”.` : 'No machines here.'}</p>}
            {wrong && <p className={css.note} role="alert">{wrong}</p>}
          </div>
        </div>
      )}
      {made && <Architecture model={made} onClose={() => { setMade(null); button()?.focus() }} />}
    </div>
  )
}

export function Setup({ model, base, changed, onChoose, onLoad, onReset }: Props) {
  const { lessons, tokens } = useLibrary()
  const [own, setOwn] = useState(false)
  return (
    <>
      <p className={css.note}>
        On screen: <strong>{model.name}</strong>
        {changed ? ' (you changed some weights)' : ''}. {model.about}
      </p>
      <button type="button" className={css.btn} onClick={onReset} disabled={!changed}>Put the weights back</button>
      <ModelInfo model={model} />

      {/* the two places a machine can come from, both in sight at once */}
      <div className={css.sources} role="group" aria-label="Where the machine comes from">
        <button type="button" aria-pressed={!own} onClick={() => setOwn(false)}>From the lessons</button>
        <button type="button" aria-pressed={own} onClick={() => setOwn(true)}>Your own weights</button>
      </div>

      {!own && <ol className={css.lessons}>
        {lessons.map((l) => (
          <li key={l.lesson}>
            <p>
              {l.href ? (
                <a href={l.href} target="_blank" rel="noreferrer">{l.lesson}<span className={css.srOnly}> (article, opens in a new tab)</span></a>
              ) : l.lesson}
            </p>
            {l.machines.map((m) => (
              <button key={m.id} type="button" aria-current={m.id === base ? 'true' : undefined} onClick={() => onChoose(m.id)}>
                <b>{m.name}</b>
                <span>{m.line}</span>
              </button>
            ))}
          </li>
        ))}
      </ol>}

      {own && <>
      <Files model={model} onLoad={onLoad} open />
      <details className={css.files}>
        <summary>The shape of the JSON file</summary>
        <p className={css.note}>“Download these weights” gives you a full example. The notes after {'//'} only explain: leave them out of a real file.</p>
        <pre className={css.code} tabIndex={0} data-scroll>{CARD_SHAPE}</pre>
        {tokens.length > 0 && (
          <>
            <p className={css.note}>An attention or transformer machine. V is the number of letters or words, W the window, D the numbers on a card.</p>
            <pre className={css.code} tabIndex={0} data-scroll>{TOKEN_SHAPE}</pre>
          </>
        )}
      </details>
      </>}
    </>
  )
}
