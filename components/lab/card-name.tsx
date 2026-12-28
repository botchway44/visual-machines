'use client'

// What is written for one card: the letter itself, or a thing's name with its picture. The screens that show a
// card machine wrap themselves in <Vocabulary>, so that nothing in between has to hand the words on.

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type { Model } from '@/lib/types'
import { show } from '@/lib/util'
import { facesOf, LETTER, unitOf, type Unit } from '@/lib/vocab'
import css from './lab.module.css'

const Words = createContext<{ faces: Record<string, string>; unit: Unit }>({ faces: {}, unit: LETTER })

export function Vocabulary({ of, children }: { of: Pick<Model, 'things' | 'unit'>; children: ReactNode }) {
  const words = useMemo(() => ({ faces: facesOf(of), unit: unitOf(of) }), [of.things, of.unit])
  return <Words.Provider value={words}>{children}</Words.Provider>
}

/** what one card stands for is called: letter, or dish */
export const useUnit = () => useContext(Words).unit

/** the picture of a named thing, if it has one */
export function useFaceOf() {
  const { faces } = useContext(Words)
  return (t: string) => (faces[t] ? `/faces/${faces[t]}.svg` : undefined)
}

export function CardName({ t }: { t: string }) {
  const src = useFaceOf()(t)
  if (!src) return <>{show(t)}</>
  // the picture and the name stay on one line, together. A <bdi>, so that no rule for spans takes hold of it
  return (
    <bdi className={css.named}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={css.face} src={src} alt="" />
      {t}
    </bdi>
  )
}
