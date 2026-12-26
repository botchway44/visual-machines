'use client'

import dynamic from 'next/dynamic'
import { ReactNode, useEffect, useState } from 'react'
import { Library, loadLibrary } from '@/lib/library'
import { CardLab } from './card-lab'
import type { RealFiles } from '@/lib/real-store'
import type { ReadyModel } from '@/lib/ready'
import { LibraryContext } from './library-context'
import type { Model, TokenModel } from '@/lib/types'
import type { Shell, View } from './walk'
import css from './lab.module.css'

// only fetched when someone hands over a downloaded model
const RealScreen = dynamic(() => import('./real').then((m) => m.RealScreen), { ssr: false })
const ReadyScreen = dynamic(() => import('./ready').then((m) => m.ReadyScreen), { ssr: false })
const TokenLab = dynamic(() => import('./token-lab').then((m) => m.TokenLab), {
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
        {intro}
      </div>
    )
  }
  return <LibraryContext.Provider value={library}><Screens library={library} /></LibraryContext.Provider>
}

function Screens({ library }: { library: Library }) {
  const tokens = library.tokens.map((m) => m.id)
  const [family, setFamily] = useState<Family>('cards')
  const [card, setCard] = useState<Model | null>(null)
  const [token, setToken] = useState<TokenModel | null>(null)

  const [view, setView] = useState<View>('start')
  const [part, setPart] = useState(0)
  const [drawer, setDrawer] = useState(false)
  const [setup, setSetup] = useState(false)
  const [flow, setFlow] = useState(false)
  const [flowWidth, setFlowWidth] = useState(320)
  const [lesson, setLesson] = useState<string | null>(null) // a machine asked for from the other family
  const [real, setReal] = useState<RealFiles | null>(null) // a downloaded GPT-2 model the reader handed over
  const [ready, setReady] = useState<ReadyModel | null>(null) // one from the ready list, not fetched yet
  const shell: Shell = { view, setView, part, setPart, drawer, setDrawer, setup, setSetup, flow, setFlow, flowWidth, setFlowWidth }

  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    // a link to a machine that does not exist falls back to the first card machine
    if (tokens.includes(q.get('model') ?? '')) setFamily('tokens')
  }, [])

  useEffect(() => {
    const open = (e: Event) => { setReady(null); setReal((e as CustomEvent<RealFiles>).detail) }
    const offer = (e: Event) => setReady((e as CustomEvent<ReadyModel>).detail)
    window.addEventListener('pg-real', open)
    window.addEventListener('pg-ready', offer)
    return () => {
      window.removeEventListener('pg-real', open)
      window.removeEventListener('pg-ready', offer)
    }
  }, [])

  const show = (next: Family) => {
    setCard(null)
    setToken(null)
    setLesson(null)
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

  const families = tokens.length === 0 ? null : (
    <div className={`${css.tabs} ${css.families}`} role="group" aria-label="Which kind of machine">
      <button type="button" aria-pressed={family === 'cards'} onClick={() => family !== 'cards' && show('cards')}>
        Cards
      </button>
      <button type="button" aria-pressed={family === 'tokens'} onClick={() => family !== 'tokens' && show('tokens')}>
        Attention and transformer
      </button>
    </div>
  )

  const screen = family === 'cards' || tokens.length === 0 ? (
    <CardLab
      shell={shell}
      initial={card}
      families={families}
      onLesson={(id) => other('tokens', id)}
      onOther={(m) => {
        setToken(m)
        setFamily('tokens')
      }}
    />
  ) : (
    <TokenLab
      shell={shell}
      initial={token}
      families={families}
      lesson={lesson}
      onLesson={(id) => other('cards', id)}
      onCards={(m) => {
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
      <div style={{ display: real || ready ? 'none' : 'contents' }}>{screen}</div>
    </>
  )
}
