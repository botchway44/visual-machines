// Reading the grids out of a PyTorch "pytorch_model.bin": a zip holding a pickle that names the grids, and
// one file of raw numbers per grid. A pickle can ask for any Python to be run, so it is never run here:
// this knows the few instructions a saved set of weights needs, and refuses everything else.

import type { Tensor } from './recipe'

const damaged = () => new Error('This is not a whole PyTorch weights file.')

export const isZip = (buffer: ArrayBuffer) => buffer.byteLength > 4 && new DataView(buffer).getUint32(0, true) === 0x04034b50

/** The files inside a zip that stores them as they are, by name. */
function unzip(buffer: ArrayBuffer) {
  const view = new DataView(buffer)
  const u16 = (at: number) => view.getUint16(at, true)
  const u32 = (at: number) => view.getUint32(at, true)
  const u64 = (at: number) => Number(view.getBigUint64(at, true))
  const text = (at: number, length: number) => new TextDecoder().decode(new Uint8Array(buffer, at, length))
  // the list of files is at the end
  let end = buffer.byteLength - 22
  while (end >= 0 && u32(end) !== 0x06054b50) end--
  if (end < 0) throw damaged()
  let count = u16(end + 10)
  let at = u32(end + 16)
  if (end >= 20 && u32(end - 20) === 0x07064b50) { // the form for very big files
    const big = u64(end - 12)
    if (u32(big) !== 0x06064b50) throw damaged()
    count = u64(big + 32)
    at = u64(big + 48)
  }
  const files = new Map<string, Uint8Array>()
  for (let i = 0; i < count; i++) {
    if (u32(at) !== 0x02014b50) throw damaged()
    if (u16(at + 10) !== 0) throw new Error('This weights file is compressed, which torch.save does not do.')
    const [nameLength, extraLength, commentLength] = [u16(at + 28), u16(at + 30), u16(at + 32)]
    const name = text(at + 46, nameLength)
    let [size, packed, start] = [u32(at + 24), u32(at + 20), u32(at + 42)]
    // sizes too big for their place are written again among the extras, in this order
    for (let e = at + 46 + nameLength; e < at + 46 + nameLength + extraLength; e += 4 + u16(e + 2)) {
      if (u16(e) !== 1) continue
      let next = e + 4
      const take = () => { const v = u64(next); next += 8; return v }
      if (size === 0xffffffff) size = take()
      if (packed === 0xffffffff) packed = take()
      if (start === 0xffffffff) start = take()
    }
    if (u32(start) !== 0x04034b50) throw damaged()
    const from = start + 30 + u16(start + 26) + u16(start + 28)
    if (from + size > buffer.byteLength) throw damaged()
    files.set(name, new Uint8Array(buffer, from, size))
    at += 46 + nameLength + extraLength + commentLength
  }
  return files
}

const KINDS: Record<string, string> = {
  FloatStorage: 'F32', HalfStorage: 'F16', BFloat16Storage: 'BF16', DoubleStorage: 'F64',
  LongStorage: 'I64', IntStorage: 'I32', ShortStorage: 'I16', CharStorage: 'I8', ByteStorage: 'U8', BoolStorage: 'BOOL',
}

/** the only names a pickle may ask for. They are only ever compared, never looked up and called. */
class Named { constructor(readonly name: string) {} }
const ORDERED = 'collections.OrderedDict'
const REBUILD = 'torch._utils._rebuild_tensor_v2'

type Stored = { kind: string; key: string }
type Grid = { storage: Stored; offset: number; shape: number[]; stride: number[] }
class Saved { constructor(readonly grid: Grid) {} }

/** Follows the pickle's instructions on a stack of plain values. */
function unpickle(bytes: Uint8Array): unknown {
  if (bytes.length > 16e6) throw damaged()
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const utf8 = new TextDecoder()
  let at = 0
  const skip = (length: number) => {
    if (at + length > bytes.length) throw damaged()
    at += length
    return at - length
  }
  const byte = () => bytes[skip(1)]
  const int = () => view.getInt32(skip(4), true)
  const uint = () => view.getUint32(skip(4), true)
  const string = (length: number) => { const from = skip(length); return utf8.decode(bytes.subarray(from, at)) }
  const line = () => {
    const to = bytes.indexOf(10, at)
    if (to < 0) throw damaged()
    const found = string(to - at)
    at++
    return found
  }

  let stack: unknown[] = []
  const marks: unknown[][] = []
  const memo = new Map<number, unknown>()
  const pop = () => { if (!stack.length) throw damaged(); return stack.pop() }
  const top = () => { if (!stack.length) throw damaged(); return stack[stack.length - 1] }
  const marked = () => {
    const items = stack
    const below = marks.pop()
    if (!below) throw damaged()
    stack = below
    return items
  }
  const last = (many: number) => { if (stack.length < many) throw damaged(); return stack.splice(stack.length - many, many) }
  const dict = () => { const d = top(); if (!(d instanceof Map)) throw damaged(); return d as Map<unknown, unknown> }
  const list = () => { const l = top(); if (!Array.isArray(l)) throw damaged(); return l as unknown[] }
  const set = (items: unknown[]) => { const d = dict(); for (let i = 0; i < items.length; i += 2) d.set(items[i], items[i + 1]) }

  for (;;) {
    const code = byte()
    switch (code) {
      case 0x80: if (byte() !== 2) throw new Error('This weights file is saved in a way that is not read here.'); break
      case 0x2e: return pop() // stop
      case 0x28: marks.push(stack); stack = []; break // mark
      case 0x7d: stack.push(new Map()); break
      case 0x5d: stack.push([]); break
      case 0x29: stack.push([]); break // empty tuple
      case 0x74: { const items = marked(); stack.push(items); break } // tuple
      case 0x85: stack.push(last(1)); break
      case 0x86: stack.push(last(2)); break
      case 0x87: stack.push(last(3)); break
      case 0x71: memo.set(byte(), top()); break
      case 0x72: memo.set(uint(), top()); break
      case 0x68: case 0x6a: {
        const key = code === 0x68 ? byte() : uint()
        if (!memo.has(key)) throw damaged()
        stack.push(memo.get(key))
        break
      }
      case 0x58: stack.push(string(uint())); break
      case 0x4a: stack.push(int()); break
      case 0x4b: stack.push(byte()); break
      case 0x4d: stack.push(view.getUint16(skip(2), true)); break
      case 0x8a: { // a long whole number, never negative here
        const length = byte()
        if (length > 7) throw damaged()
        let value = 0
        for (let i = 0; i < length; i++) value += byte() * 256 ** i
        stack.push(value)
        break
      }
      case 0x88: stack.push(true); break
      case 0x89: stack.push(false); break
      case 0x4e: stack.push(null); break
      case 0x73: set(last(2)); break
      case 0x75: { const items = marked(); set(items); break }
      case 0x61: { const [item] = last(1); list().push(item); break }
      case 0x65: { const items = marked(); const into = list(); for (const item of items) into.push(item); break }
      case 0x62: pop(); dict(); break // notes PyTorch hangs on the list of grids, not needed
      case 0x63: { // a name
        const name = `${line()}.${line()}`
        const storage = name.startsWith('torch.') && Object.hasOwn(KINDS, name.slice(6))
        if (name !== ORDERED && name !== REBUILD && !storage) throw new Error(`This weights file asks for “${name}”, which a file of weights has no need of.`)
        stack.push(new Named(name))
        break
      }
      case 0x51: { // where a grid's numbers are
        const id = pop()
        if (!Array.isArray(id) || id[0] !== 'storage' || !(id[1] instanceof Named) || !/^\d+$/.test(String(id[2]))) throw damaged()
        const kind = KINDS[id[1].name.slice(6)]
        if (!kind) throw damaged()
        stack.push({ kind, key: String(id[2]) } satisfies Stored)
        break
      }
      case 0x52: { // make something from a name
        const [made, args] = last(2)
        if (!(made instanceof Named) || !Array.isArray(args)) throw damaged()
        if (made.name === ORDERED && !args.length) stack.push(new Map())
        else if (made.name === REBUILD) {
          const [storage, offset, shape, stride] = args as [Stored, number, number[], number[]]
          stack.push(new Saved({ storage, offset, shape, stride }))
        } else throw damaged()
        break
      }
      default:
        throw new Error('This weights file holds instructions that are not read here.')
    }
  }
}

/** The grids of a torch.save file that are wanted, by name. */
export function readTorch(buffer: ArrayBuffer, drop: string, wanted: (name: string) => boolean) {
  const files = unzip(buffer)
  const pickle = [...files.keys()].find((name) => name === 'data.pkl' || name.endsWith('/data.pkl'))
  if (!pickle) throw damaged()
  const folder = pickle.slice(0, -'data.pkl'.length)
  const order = files.get(`${folder}byteorder`)
  if (order && new TextDecoder().decode(order) !== 'little') throw new Error('This weights file has its numbers the other way round, which is not read here.')
  const saved = unpickle(files.get(pickle)!)
  if (!(saved instanceof Map)) throw damaged()
  const whole = (n: unknown) => Number.isInteger(n) && (n as number) >= 0
  const out = new Map<string, Tensor>()
  for (const [name, value] of saved) {
    if (typeof name !== 'string') throw damaged()
    const short = name.startsWith(drop) ? name.slice(drop.length) : name
    if (!wanted(short)) continue
    if (!(value instanceof Saved)) throw damaged()
    const { storage, offset, shape, stride } = value.grid
    if (storage?.kind !== 'F32') throw new Error(`Only 32-bit numbers are read for now, and “${name}” is ${storage?.kind}.`)
    if (!whole(offset) || !Array.isArray(shape) || !shape.every(whole) || !Array.isArray(stride)) throw damaged()
    // row after row, with no gaps, as saved weights are
    let many = 1
    for (let d = shape.length - 1; d >= 0; d--) {
      if (shape[d] > 1 && stride[d] !== many) throw new Error(`The grid “${name}” is not stored row after row.`)
      many *= shape[d]
    }
    const raw = files.get(`${folder}data/${storage.key}`)
    if (!raw || (offset + many) * 4 > raw.length) throw damaged()
    const from = raw.byteOffset + offset * 4
    out.set(short, { shape, data: new Float32Array(buffer.slice(from, from + many * 4)) })
  }
  return out
}
