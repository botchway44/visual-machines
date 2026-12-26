// Two ways of cutting text into pieces, both BPE (glue the pairs that were learned, in the order learned):
// "byte-bpe" (GPT-2) works on bytes; "byte-fallback-bpe" (SentencePiece style) works on letters, writes a space
// as ▁ and spells a letter it has no piece for as its bytes, <0xE2> and so on.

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

type Added = { id: number; content: string; special?: boolean; normalized?: boolean }
type Json = {
  model: { type?: string; vocab: Record<string, number>; merges: (string | [string, string])[]; byte_fallback?: boolean; unk_token?: string }
  added_tokens?: Added[]
  normalizer?: { type: string; pattern?: { String?: string }; content?: string } | null
  post_processor?: { type: string; single?: { SpecialToken?: { id: string }; Sequence?: unknown }[]; special_tokens?: Record<string, { ids: number[] }> } | null
}

export function tokenizer(json: Json, words = 'byte-bpe') {
  // older files, GPT-2's among them, do not say which kind they are: a list of pairs to glue means BPE
  if ((json.model?.type ?? (json.model?.merges ? 'BPE' : '')) !== 'BPE') throw new Error('Only BPE word pieces are read for now.')
  const { vocab, merges } = json.model
  const rank = new Map(merges.map((m, i) => [typeof m === 'string' ? m : m.join(' '), i]))
  const pieces = new Map<number, string>(Object.entries(vocab).map(([p, id]) => [id, p]))
  /** glue the neighbouring pair that was learned first, until no pair is known */
  const glue = (parts: string[]) => {
    for (;;) {
      let best = -1
      let at = -1
      for (let i = 0; i + 1 < parts.length; i++) {
        const r = rank.get(`${parts[i]} ${parts[i + 1]}`)
        if (r !== undefined && (best < 0 || r < best)) { best = r; at = i }
      }
      if (at < 0) return parts
      parts.splice(at, 2, parts[at] + parts[at + 1])
    }
  }
  if (words === 'byte-fallback-bpe') return fallback(json, pieces, glue)
  if (json.model.byte_fallback) throw new Error('This tokenizer does not cut text the way the recipe says.')

  const chars = byteChars()
  const byteOf = new Map(chars.map((c, b) => [c, b]))
  const special = new Set((json.added_tokens ?? []).map((t) => t.id))
  const split = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu
  const utf8 = new TextEncoder()

  const encode = (text: string) => (text.match(split) ?? []).flatMap((word) =>
    glue(Array.from(utf8.encode(word), (b) => chars[b])).map((p) => vocab[p]).filter((id) => id !== undefined))

  const decode = (ids: number[]) => new TextDecoder().decode(new Uint8Array(
    ids.filter((id) => !special.has(id)).flatMap((id) => Array.from(pieces.get(id) ?? '', (c) => byteOf.get(c) ?? 63)),
  ))
  return { encode, decode }
}


const byteName = /^<0x([0-9A-F]{2})>$/

function fallback(json: Json, pieces: Map<number, string>, glue: (parts: string[]) => string[]) {
  const { vocab, byte_fallback, unk_token } = json.model
  const space = json.normalizer
  if (!byte_fallback || space?.type !== 'Replace' || space.pattern?.String !== ' ' || space.content !== '▁')
    throw new Error('This tokenizer does not cut text the way the recipe says.')
  const added = json.added_tokens ?? []
  for (const t of added) pieces.set(t.id, t.content)
  const special = new Set(added.filter((t) => t.special).map((t) => t.id))
  // the pieces the tokenizer puts before every text (the "beginning" mark)
  const template = json.post_processor?.single ?? []
  const first = template.slice(0, Math.max(0, template.findIndex((p) => p.Sequence)))
    .flatMap((p) => json.post_processor!.special_tokens?.[p.SpecialToken?.id ?? '']?.ids ?? [])
  const utf8 = new TextEncoder()

  /** Cuts out the added pieces, longest first where two start together, and hands the rest on. */
  const around = (normalized: boolean, rest: (text: string) => number[]) => {
    const ids = new Map(added.filter((t) => !!t.normalized === normalized).map((t) => [t.content, t.id]))
    if (!ids.size) return rest
    const any = new RegExp(`(${Array.from(ids.keys()).sort((a, b) => b.length - a.length).map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`)
    return (text: string) => text.split(any).flatMap((part, i) => (i % 2 ? [ids.get(part)!] : part ? rest(part) : []))
  }
  const plain = (text: string) => glue(Array.from(text).flatMap((c) =>
    vocab[c] !== undefined ? [c] : Array.from(utf8.encode(c), (b) => `<0x${b.toString(16).toUpperCase().padStart(2, '0')}>`),
  )).map((p) => vocab[p] ?? vocab[unk_token ?? '']).filter((id) => id !== undefined)
  const normalized = around(true, plain)
  const cut = around(false, (text) => normalized(text.replaceAll(' ', '▁')))

  const encode = (text: string) => first.concat(cut(text))
  const decode = (ids: number[]) => new TextDecoder().decode(new Uint8Array(ids.filter((id) => !special.has(id)).flatMap((id) => {
    const piece = pieces.get(id) ?? ''
    const byte = byteName.exec(piece)
    return byte ? [parseInt(byte[1], 16)] : Array.from(utf8.encode(piece.replaceAll('▁', ' ')))
  })))
  /** what to show for a piece that spells nothing, such as the beginning mark */
  const name = (id: number) => (special.has(id) ? pieces.get(id)! : '')
  return { encode, decode, name }
}
