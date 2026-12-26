// Where to write each score on its line, so that no two numbers touch.

type Point = [number, number]

/** A point on the S-shaped curve the start screen draws from `a` down to `b`, `t` of the way along. */
const on = ([x1, y1]: Point, [x2, y2]: Point, t: number): Point => {
  const u = 1 - t
  return [x1 + (x2 - x1) * t * t * (3 - 2 * t), y1 * u * u * u + ((y1 + y2) / 2) * 3 * u * t + y2 * t * t * t]
}

/** The point of that curve at height `y`. */
function atHeight(a: Point, b: Point, y: number) {
  let low = 0
  let high = 1
  for (let i = 0; i < 24; i++) {
    const t = (low + high) / 2
    if (on(a, b, t)[1] < y) low = t
    else high = t
  }
  return on(a, b, low)
}

/**
 * The middle of each label. A label sits on the end of its own line, centred over its guess; when that place is taken
 * (two guesses one under the other), it moves up its line, and only then to one side.
 * `sizes` are the width and height of each label, `width` is that of the drawing.
 */
export function labelSpots(meet: Point, ends: Point[], sizes: Point[], width: number): Point[] {
  const placed: { at: Point; size: Point }[] = []
  return ends.map((end, i) => {
    const [w, h] = sizes[i]
    const bottom = end[1] - h / 2
    const free = (at: Point) => placed.every((p) => Math.abs(at[0] - p.at[0]) >= (w + p.size[0]) / 2 || Math.abs(at[1] - p.at[1]) >= (h + p.size[1]) / 2)
    const find = () => {
      for (const aside of [0, 1, -1, 2, -2, 3, -3]) {
        for (let y = bottom; y >= meet[1] - h; y -= 1) {
          const [x] = y === bottom ? end : atHeight(meet, end, Math.max(meet[1], y))
          const at: Point = [Math.max(w / 2, Math.min(width - w / 2, x + aside * (w / 2 + 2))), y]
          if (free(at)) return at
        }
      }
      return [end[0], bottom] as Point
    }
    const at = find()
    placed.push({ at, size: sizes[i] })
    return at
  })
}
