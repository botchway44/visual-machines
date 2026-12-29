'use client'

import dynamic from 'next/dynamic'
import { ComponentType, ReactNode, useEffect, useRef, useState } from 'react'
import { Library, loadLibrary } from '@/lib/library'
import { CardLab } from './card-lab'
import { uploads } from './files'
import { NEW_TRAINING, NewTraining, usualDraft } from './new-training'
import { madeId, makeMachine } from '@/lib/new-machine'
import { readPlace } from '@/lib/place'
import type { RealFiles } from '@/lib/real-store'
import type { ReadyModel } from '@/lib/ready'
import { LibraryContext } from './library-context'
import { Reload } from './parts'
import type { Model, TokenModel } from '@/lib/types'
import { useShell } from './walk'
import css from './lab.module.css'

/** In place of a screen whose file could not be fetched, as happens when the site was updated under an open page. */
function Gone({ onBack }: { onBack?: () => void }) {
  return (
    <div className={`${css.root} ${css.screen}`} data-pg-screen="">
      <header className={css.walkHead}>
        <div className={css.headLeft}>
          {onBack && (
            <button type="button" className={css.back} aria-label="Back to our machines" title="Back to our machines" onClick={onBack}>
              <svg width="10" height="16" viewBox="0 0 10 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2 2 8l6 6" /></svg>
            </button>
          )}
        </div>
      </header>
      <div className={css.walkStage}>
        <div className={css.part}>
          <h1>This screen did not open</h1>
          <p className={css.say} role="alert">The screen could not be opened. The site may have been updated while this page was open. Reload the page and try again.</p>
          <div className={css.actions} style={{ justifyContent: 'center' }}><Reload /></div>
        </div>
      </div>
    </div>
  )
}
const orGone = <P,>(screen: Promise<ComponentType<P>>) => screen.catch(() => Gone as ComponentType<P>)

// only fetched when someone hands over a downloaded model
const RealScreen = dynamic(() => orGone(import('./real').then((m) => m.RealScreen)), { ssr: false })
const ReadyScreen = dynamic(() => orGone(import('./ready').then((m) => m.ReadyScreen)), { ssr: false })
const TokenLab = dynamic(() => orGone(import('./token-lab').then((m) => m.TokenLab)), {
  ssr: false,
  loading: () => <div className={css.root}><p className={css.top}>Loading…</p></div>,
})

type Family = 'cards' | 'tokens'

const fromFolder = async (file: string) => {
  const got = await fetch(`/lessons/${file}`)
  if (!got.ok) throw new Error(`The lesson file “${file}” could not be fetched.`)
  return got.json()
}

/** Fetches the lessons, then shows the screens. */
export function Lab({ intro }: { intro: ReactNode }) {
  const [library, setLibrary] = useState<Library | null>(null)
  const [wrong, setWrong] = useState('')
  useEffect(() => {
    loadLibrary(fromFolder).then(setLibrary, (e) => setWrong(e instanceof Error ? e.message : 'The lessons could not be read.'))
  }, [])
  if (!library) {
    return (
      <div className={css.root}>
        <p className={css.top} role={wrong ? 'alert' : 'status'}>{wrong || 'Loading the lessons…'}</p>
        {/* in the page for search engines and screen readers, but not on screen: it flashed before the lab came */}
        <div className={wrong ? undefined : css.unseen}>{intro}</div>
        <noscript><style>{`.${css.unseen}{position:static!important;width:auto!important;height:auto!important;clip-path:none!important}`}</style></noscript>
      </div>
    )
  }
  return <LibraryContext.Provider value={library}><Screens library={library} /></LibraryContext.Provider>
}

function Screens({ library }: { library: Library }) {
  const tokens = library.tokens.map((m) => m.id)
  // these screens are only drawn in the browser, so the address can be read at once
  const [family, setFamily] = useState<Family>(() => {
    const asked = new URLSearchParams(window.location.search).get('model')
    const known = tokens.includes(asked ?? '') || library.cards.some((m) => m.id === asked)
    return tokens.includes(known ? asked! : library.opens) ? 'tokens' : 'cards'
  })
  const [card, setCard] = useState<Model | null>(null)
  const [token, setToken] = useState<TokenModel | null>(null)

  const shell = useShell('start')
  const { setView, setPart, setDrawer, setSetup } = shell
  const [lesson, setLesson] = useState<string | null>(null) // a machine asked for from the other family
  const [real, setReal] = useState<RealFiles | null>(null) // a downloaded GPT-2 model the reader handed over
  const [ready, setReady] = useState<ReadyModel | null>(null) // one from the ready list, not fetched yet
  const [making, setMaking] = useState(false) // choosing the sizes and the text of a new machine
  const [draft, setDraft] = useState(usualDraft) // the choices, kept for the next time
  const [fresh, setFresh] = useState(0) // the machine in `card` was just made: its training opens at once
  const made = useRef(0)
  const before = useRef<HTMLElement | null>(null) // where the keyboard was

  useEffect(() => {
    // a reload in the middle of training a machine made here: bring the machine back, which opens its training
    const kept = readPlace()?.model
    if (kept) {
      if (!uploads.some((m) => m.id === kept.id)) uploads.push(kept)
      const n = Number(kept.id.split('-').pop())
      made.current = Math.max(made.current, n)
      if ('kind' in kept) {
        setFamily('tokens')
        setToken(kept)
      } else {
        setFamily('cards')
        setCard(kept)
      }
      setFresh(n)
    }
  }, [])

  useEffect(() => {
    const open = (e: Event) => { setReady(null); setReal((e as CustomEvent<RealFiles>).detail) }
    const offer = (e: Event) => setReady((e as CustomEvent<ReadyModel>).detail)
    window.addEventListener('pg-real', open)
    const make = () => { before.current = document.activeElement as HTMLElement | null; setMaking(true) }
    window.addEventListener('pg-ready', offer)
    window.addEventListener(NEW_TRAINING, make)
    return () => {
      window.removeEventListener('pg-real', open)
      window.removeEventListener('pg-ready', offer)
      window.removeEventListener(NEW_TRAINING, make)
    }
  }, [])

  const show = (next: Family) => {
    setCard(null)
    setToken(null)
    setLesson(null)
    setFresh(0)
    window.history.replaceState(window.history.state, '', window.location.pathname)
    setPart(0)
    setFamily(next)
  }

  /** Open a lesson's machine that belongs to the other family. */
  const other = (next: Family, id: string) => {
    show(next)
    if (next === 'tokens') setLesson(id)
    else setCard(library.cards.find((m) => m.id === id) ?? null)
  }

  const start: Parameters<typeof NewTraining>[0]['onStart'] = (choices) => {
    // a number that is not taken by a machine already in the list
    let n = made.current + 1
    while (uploads.some((m) => m.id === madeId(n))) n++
    made.current = n
    const machine = makeMachine(choices, n)
    uploads.push(machine)
    show('kind' in machine ? 'tokens' : 'cards')
    setView('start')
    setSetup(false)
    setDrawer(false)
    if ('kind' in machine) setToken(machine)
    else setCard(machine)
    setFresh(n)
    setMaking(false)
  }

  const screen = family === 'cards' || tokens.length === 0 ? (
    <CardLab
      key={fresh}
      shell={shell}
      initial={card}
      fresh={fresh > 0}
      onLesson={(id) => other('tokens', id)}
      onOther={(m) => {
        setFresh(0)
        setToken(m)
        setFamily('tokens')
      }}
    />
  ) : (
    <TokenLab
      key={fresh}
      shell={shell}
      initial={token}
      fresh={fresh > 0}
      lesson={lesson}
      onLesson={(id) => other('cards', id)}
      onCards={(m) => {
        setFresh(0)
        setCard(m)
        setFamily('cards')
      }}
    />
  )

  return (
    <>
      {ready && <ReadyScreen key={ready.name} model={ready} onBack={() => setReady(null)} />}
      {real && <RealScreen key={real.name} files={real} onBack={() => setReal(null)} />}
      {/* hidden, not removed, so changed weights and training are still there on the way back */}
      {making && (
        <NewTraining
          draft={draft}
          onDraft={setDraft}
          onStart={start}
          onBack={() => { setMaking(false); requestAnimationFrame(() => before.current?.focus()) }}
        />
      )}
      <div style={{ display: real || ready || making ? 'none' : 'contents' }}>{screen}</div>
    </>
  )
}
