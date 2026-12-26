// Byte-level BPE, the way GPT-2 cuts text into pieces.

/** Every byte written as one visible character, the way GPT-2's word pieces are stored. */
function byteChars() {
  const chars: string[] = []
  let spare = 0
  for (let b = 0; b < 256; b++) {
    const visible = (b >= 33 && b <= 126) || (b >= 161 && b <= 172) || b >= 174
    chars.push(String.fromCharCode(visible ? b : 256 + spare++))
  }
  return chars
}

export function tokenizer(json: { model: { type: string; vocab: Record<string, number>; merges: (string | [string, string])[] }; added_tokens?: { id: number; content: string }[] }) {
  if (json.model?.type !== 'BPE') throw new Error('Only GPT-2 style (BPE) word pieces are read for now.')
  const { vocab, merges } = json.model
  const chars = byteChars()
  const byteOf = new Map(chars.map((c, b) => [c, b]))
  const rank = new Map(merges.map((m, i) => [typeof m === 'string' ? m : m.join(' '), i]))
  const pieces = new Map<number, string>(Object.entries(vocab).map(([p, id]) => [id, p]))
  const special = new Set((json.added_tokens ?? []).map((t) => t.id))
  const split = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu
  const utf8 = new TextEncoder()

  const encode = (text: string) => (text.match(split) ?? []).flatMap((word) => {
    const parts = Array.from(utf8.encode(word), (b) => chars[b])
    for (;;) {
      // glue the neighbouring pair that was learned first, until no pair is known
      let best = -1
      let at = -1
      for (let i = 0; i + 1 < parts.length; i++) {
        const r = rank.get(`${parts[i]} ${parts[i + 1]}`)
        if (r !== undefined && (best < 0 || r < best)) { best = r; at = i }
      }
      if (at < 0) break
      parts.splice(at, 2, parts[at] + parts[at + 1])
    }
    return parts.map((p) => vocab[p]).filter((id) => id !== undefined)
  })

  const decode = (ids: number[]) => new TextDecoder().decode(new Uint8Array(
    ids.filter((id) => !special.has(id)).flatMap((id) => Array.from(pieces.get(id) ?? '', (c) => byteOf.get(c) ?? 63)),
  ))
  return { encode, decode }
}

