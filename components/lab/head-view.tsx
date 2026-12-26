'use client'

import { useState } from 'react'
import { num } from '@/lib/util'
import { curve, Moving } from './guess-lines'
import css from './lab.module.css'

const COLOURS = ['#6f9ee8', '#d99a4e', '#66b58a', '#c27bc0']
const colour = (h: number) => COLOURS[h % COLOURS.length]

const COLUMN = 86
const SHOWN = 4 // numbers of a list that fit in a column

type Props = {
  names: string[]
  said: string[]
  /** the places that ask */
  askers: number[]
  asker: number
  onAsker: (i: number) => void
  head: number
  heads: number
  onHead: (h: number) => void
  /** [asking place][looked-at place], for the chosen head; a row stops where looking is not allowed */
  looks: number[][]
  /** what every word hands over, whole lists */
  content: number[][]
  /** what every asker ends up with: the heads' short lists side by side */
  looked: number[][]
}

/**
 * One head at a time: a line from the asking word to every word it may look at, thick by its share.
 * Each word's content numbers travel down the line, shrunk by that share, and add up into the head's
 * short list. Below, the short lists of all heads sit side by side.
 */
export function HeadView({ names, said, askers, asker, onAsker, head, heads, onHead, looks, content, looked }: Props) {
  const small = content[0].length / heads
  const part = (list: number[], h = head) => list.slice(h * small, (h + 1) * small)
  const shares = looks[asker]
  const some = Math.min(small, SHOWN)
  const width = Math.max(names.length * COLUMN, 2 * COLUMN)
  const middle = width / 2
  const listTop = 26
  const from = listTop + some * 15 + 10
  const to = from + 130
  const made = part(looked[asker])
  const [open, setOpen] = useState(false)

  return (
    <div className={css.headView}>
      {askers.length > 1 && (
        <div className={css.askers} role="group" aria-label="Who is asking">
          <span>Asking:</span>
          {askers.map((i) => (
            <button key={i} type="button" aria-pressed={i === asker} onClick={() => onAsker(i)}>{names[i]}</button>
          ))}
        </div>
      )}
      <div className={css.scrollX} data-scroll="">
        <svg
          key={`${head}-${asker}`}
          className={css.headSvg}
          width={width}
          height={to + 34 + some * 15}
          role="img"
          aria-label={`Head ${head + 1}: ${said[asker]} looks at ${shares.map((s, j) => `${said[j]} ${Math.round(s * 100)}%`).join(', ')}`}
          style={{ color: colour(head) }}
        >
          {names.map((name, j) => {
            const x = j * COLUMN + COLUMN / 2
            const share = shares[j]
            const path = curve([x, from], [middle, to])
            return (
              <g key={j} opacity={share === undefined ? 0.25 : 1}>
                <text className={css.headWord} x={x} y={14} textAnchor="middle">{name}</text>
                {part(content[j]).slice(0, SHOWN).map((v, k) => (
                  <text key={k} className={css.headValue} x={x} y={listTop + 10 + k * 15} textAnchor="middle">{num(v)}</text>
                ))}
                {share !== undefined && (
                  <>
                    <path d={path} className={css.headLine} style={{ strokeWidth: 0.6 + share * 9, opacity: 0.2 + share * 0.8 }} />
                    <text className={css.headShare} x={x} y={from + 16} textAnchor="middle">{Math.round(share * 100)}%</text>
                    {share >= 0.005 && part(content[j]).slice(0, SHOWN).map((v, k) => (
                      <Moving key={k} path={path} text={num(share * v)} delay={k / some + j / (names.length * some)} />
                    ))}
                  </>
                )}
              </g>
            )
          })}
          <circle cx={middle} cy={to} r="4" fill="currentColor" />
          <text className={css.headWord} x={middle} y={to + 20} textAnchor="middle">{names[asker]}</text>
          {made.slice(0, SHOWN).map((v, k) => (
            <text key={k} className={css.headValue} x={middle} y={to + 40 + k * 15} textAnchor="middle">{num(v)}</text>
          ))}
        </svg>
      </div>
      <p className={css.note}>
        Each column starts with the numbers that word hands over to head {head + 1}. They shrink by the share on the way down, and
        what arrives is added up, place by place.{small > SHOWN ? ` The first ${SHOWN} of ${small} numbers are shown.` : ''}
      </p>
      {heads > 1 && (
        <>
          <p className={css.note}>All {heads} heads side by side make the list {names[asker]} takes with it:</p>
          <div className={css.joined}>
            {Array.from({ length: heads }, (_, h) => (
              <button key={h} type="button" aria-pressed={h === head} aria-label={`Head ${h + 1}: ${part(looked[asker], h).map((v) => num(v)).join(', ')}`} style={{ borderColor: colour(h), color: colour(h) }} onClick={() => onHead(h)}>
                <b>Head {h + 1}</b>
                {part(looked[asker], h).slice(0, open ? small : SHOWN).map((v, k) => <span key={k}>{num(v)}</span>)}
              </button>
            ))}
          </div>
          {small > SHOWN && (
            <button type="button" className={css.link} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Show fewer' : 'Show every number'}</button>
          )}
        </>
      )}
    </div>
  )
}
