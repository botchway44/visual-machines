'use client'

import { ReactNode, useEffect, useState } from 'react'
import css from './playground.module.css'

/** A section that can fold away. On a phone it starts folded. */
export function Panel({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(true)
  useEffect(() => {
    if (window.matchMedia('(max-width: 640px)').matches) setOpen(false)
  }, [])
  return (
    <section className={`${css.panel} ${className || ''}`} aria-label={title}>
      <h2 className={css.h2}>
        <button type="button" className={css.fold} aria-expanded={open} onClick={() => setOpen(!open)}>
          {title}
          <span aria-hidden="true">{open ? '–' : '+'}</span>
        </button>
      </h2>
      {open && children}
    </section>
  )
}
