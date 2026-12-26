'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import css from './docs.module.css'

// "‹ Lab" above the title. Once it has scrolled out of sight, only the arrow stays, in the left margin.
export function Back() {
  const top = useRef<HTMLDivElement>(null)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const seen = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting))
    if (top.current) seen.observe(top.current)
    return () => seen.disconnect()
  }, [])
  const arrow = (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12.5 4.5 7 10l5.5 5.5" />
    </svg>
  )
  return (
    <div ref={top}>
      <Link href="/" className={css.back} aria-label="Back to the lab" title="Back to the lab">
        {arrow}
        Lab
      </Link>
      {scrolled && (
        <Link href="/" className={css.side} aria-label="Back to the lab" title="Back to the lab">
          {arrow}
        </Link>
      )}
    </div>
  )
}
