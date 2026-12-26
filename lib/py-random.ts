// Python's `random`, number for number, so that the training room starts from the same weights and reads the same
// pieces as the course's scripts. This is the Mersenne Twister and the few functions of random.py that they use.

export function pyRandom(seed: number) {
  const mt = new Uint32Array(624)
  let at = 624
  // random.seed(a whole number): init_by_array with the 32-bit parts of its size
  const key: number[] = []
  let rest = Math.abs(Math.trunc(seed))
  do {
    key.push(rest % 4294967296)
    rest = Math.floor(rest / 4294967296)
  } while (rest)
  mt[0] = 19650218
  for (let i = 1; i < 624; i++) mt[i] = Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1812433253) + i
  let i = 1
  let j = 0
  for (let k = Math.max(624, key.length); k; k--) {
    mt[i] = (mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + key[j] + j
    i++
    j++
    if (i >= 624) { mt[0] = mt[623]; i = 1 }
    if (j >= key.length) j = 0
  }
  for (let k = 623; k; k--) {
    mt[i] = (mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i
    i++
    if (i >= 624) { mt[0] = mt[623]; i = 1 }
  }
  mt[0] = 0x80000000

  /** the next 32 random bits */
  const next = () => {
    if (at >= 624) {
      for (let k = 0; k < 624; k++) {
        const y = (mt[k] & 0x80000000) | (mt[(k + 1) % 624] & 0x7fffffff)
        mt[k] = mt[(k + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0)
      }
      at = 0
    }
    let y = mt[at++]
    y ^= y >>> 11
    y ^= (y << 7) & 0x9d2c5680
    y ^= (y << 15) & 0xefc60000
    return (y ^ (y >>> 18)) >>> 0
  }

  const random = () => {
    const a = next() >>> 5
    const b = next() >>> 6
    return (a * 67108864 + b) / 9007199254740992
  }
  /** a whole number from 0 to n - 1 (n below 2^32): randrange(n) */
  const below = (n: number) => {
    const bits = 32 - Math.clz32(n)
    let r = next() >>> (32 - bits)
    while (r >= n) r = next() >>> (32 - bits)
    return r
  }
  return {
    random,
    below,
    state: () => ({ mt: mt.slice(), at }),
    restore: (s: { mt: Uint32Array; at: number }) => {
      mt.set(s.mt)
      at = s.at
    },
    uniform: (a: number, b: number) => a + (b - a) * random(),
    choice: <T>(list: readonly T[]) => list[below(list.length)],
    shuffle: <T>(list: T[]) => {
      for (let i = list.length - 1; i > 0; i--) {
        const j = below(i + 1)
        ;[list[i], list[j]] = [list[j], list[i]]
      }
      return list
    },
    /** k different places out of n: sample(range(n), k) */
    sample: (n: number, k: number) => {
      const setsize = 21 + (k > 5 ? 4 ** Math.ceil(Math.log(k * 3) / Math.log(4)) : 0)
      if (n <= setsize) {
        const pool = Array.from({ length: n }, (_, i) => i)
        return Array.from({ length: k }, (_, i) => {
          const j = below(n - i)
          const got = pool[j]
          pool[j] = pool[n - i - 1]
          return got
        })
      }
      const chosen = new Set<number>()
      while (chosen.size < k) chosen.add(below(n))
      return Array.from(chosen)
    },
  }
}
