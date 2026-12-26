'use client'

// A short list to choose one from, drawn like the machine picker rather than by the browser.

import { KeyboardEvent, useEffect, useRef, useState } from 'react'
import css from './lab.module.css'

export function Select({ label, value, options, onChange }: {
  label: string
  /** the place of the chosen one in `options` */
  value: number
  options: string[]
  onChange: (i: number) => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = () => box.current?.querySelector<HTMLButtonElement>(`.${css.pickerButton}`)
  const items = () => Array.from(box.current?.querySelectorAll<HTMLButtonElement>('li button') ?? [])

  useEffect(() => {
    if (!open) return
    items()[value]?.focus({ preventScroll: true })
    items()[value]?.scrollIntoView({ block: 'nearest' })
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
    }
  }, [open])

  const close = () => { setOpen(false); button()?.focus() }
  const key = (e: KeyboardEvent) => {
    // the arrows are for this list, never for the walk-through behind it
    if (e.key.startsWith('Arrow')) e.stopPropagation()
    if (!open) return
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close() }
    const list = items()
    const at = list.indexOf(document.activeElement as HTMLButtonElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    list[(to + list.length) % list.length]?.focus()
  }

  return (
    <div className={`${css.picker} ${css.select}`} ref={box} onKeyDown={key}>
      <button type="button" className={css.pickerButton} aria-expanded={open} aria-label={`${label}: ${options[value] ?? ''}`} onClick={() => setOpen(!open)}>
        <span className={css.muted}>{label}</span>
        <b>{options[value]}</b>
        <svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg>
      </button>
      {open && (
        <div className={css.pickerList} data-scroll>
          <ul>
            {options.map((name, i) => (
              <li key={i}>
                <button type="button" aria-current={i === value ? 'true' : undefined} onClick={() => { onChange(i); close() }}><b>{name}</b></button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
