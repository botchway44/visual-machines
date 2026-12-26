'use client'
import { useEffect, useRef } from 'react'
import css from './lab.module.css'

const GAP = 22 // between dots
const REACH = 140 // how far the pointer is felt
const PUSH = 7 // the furthest a dot is pushed aside

/** The faint dots behind the start screen. They part gently around the pointer and settle back. */
export function DotField() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const host = canvas.parentElement!
    const g = canvas.getContext('2d')!
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    const dark = matchMedia('(prefers-color-scheme: dark)')

    // each dot: home x, home y, offset x, offset y, speed x, speed y
    let dots = new Float32Array(0)
    let width = 0, height = 0, ink = '', frame = 0, before = 0
    // where the pointer is, and a slower follower of it, which is what the dots feel
    const aim = { x: 0, y: 0, inside: false }
    const at = { x: 0, y: 0, strength: 0 }

    const draw = () => {
      g.clearRect(0, 0, width, height)
      g.fillStyle = ink
      for (let i = 0; i < dots.length; i += 6) g.fillRect(dots[i] + dots[i + 2] - 1, dots[i + 1] + dots[i + 3] - 1, 2, 2)
    }

    const step = (now: number) => {
      const t = Math.min((now - before) / 16.7, 2) || 1 // in 60ths of a second
      before = now
      const follow = 1 - Math.pow(0.9, t)
      at.x += (aim.x - at.x) * follow
      at.y += (aim.y - at.y) * follow
      at.strength += ((aim.inside ? 1 : 0) - at.strength) * follow
      let moving = Math.abs(aim.x - at.x) + Math.abs(aim.y - at.y) > 0.5 || Math.abs((aim.inside ? 1 : 0) - at.strength) > 0.01
      for (let i = 0; i < dots.length; i += 6) {
        const dx = dots[i] - at.x, dy = dots[i + 1] - at.y
        const d = Math.hypot(dx, dy)
        let toX = 0, toY = 0
        if (d < REACH && d > 0) {
          const near = 1 - d / REACH
          const push = at.strength * PUSH * near * near * (3 - 2 * near)
          toX = (dx / d) * push
          toY = (dy / d) * push
        }
        for (let k = 0; k < 2; k++) {
          const o = i + 2 + k, v = i + 4 + k
          dots[v] = (dots[v] + ((k ? toY : toX) - dots[o]) * 0.02 * t) * Math.pow(0.88, t)
          dots[o] += dots[v] * t
          if (Math.abs(dots[v]) > 0.01) moving = true
        }
      }
      draw()
      frame = moving ? requestAnimationFrame(step) : 0 // nothing runs while nothing moves
    }

    const wake = () => {
      if (!frame) {
        before = performance.now()
        frame = requestAnimationFrame(step)
      }
    }

    const lay = () => {
      const ratio = window.devicePixelRatio || 1
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = width * ratio
      canvas.height = height * ratio
      g.setTransform(ratio, 0, 0, ratio, 0, 0)
      ink = getComputedStyle(canvas).color
      const xs = Math.ceil(width / GAP), ys = Math.ceil(height / GAP)
      dots = new Float32Array(xs * ys * 6)
      const left = (width - (xs - 1) * GAP) / 2, top = (height - (ys - 1) * GAP) / 2
      for (let x = 0; x < xs; x++)
        for (let y = 0; y < ys; y++) dots.set([left + x * GAP, top + y * GAP], (x * ys + y) * 6)
      draw()
    }

    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || calm.matches) return
      const box = canvas.getBoundingClientRect()
      aim.x = e.clientX - box.left
      aim.y = e.clientY - box.top
      if (!aim.inside && at.strength < 0.01) Object.assign(at, { x: aim.x, y: aim.y })
      aim.inside = true
      wake()
    }
    const leave = () => {
      aim.inside = false
      wake()
    }

    const size = new ResizeObserver(lay)
    size.observe(canvas)
    dark.addEventListener('change', lay)
    host.addEventListener('pointermove', move)
    host.addEventListener('pointerleave', leave)
    return () => {
      cancelAnimationFrame(frame)
      size.disconnect()
      dark.removeEventListener('change', lay)
      host.removeEventListener('pointermove', move)
      host.removeEventListener('pointerleave', leave)
    }
  }, [])

  return <canvas ref={ref} className={css.dots} aria-hidden="true" />
}
