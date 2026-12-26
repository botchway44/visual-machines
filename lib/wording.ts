// The titles and sentences on screen are not in the code. Their defaults are the JSON files in lib/wording,
// and a machine (or its lesson file, or a recipe.json) may write its own under "wording". Text from a file is
// only ever shown as plain text.

export type Wording = Record<string, string>
export type Values = Record<string, string | number>

const PLACEHOLDER = /\{(\w+)\}/g
const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key)

/** `say(key, values)` gives the sentence with its {placeholders} filled in. A file's own sentence is used
 *  when it is text and asks only for values that exist; otherwise the default is. */
export function wording(defaults: Wording, own: unknown, always: Values = {}) {
  return (key: string, values: Values = {}): string => {
    const all: Values = { ...always, ...values }
    const written = own && typeof own === 'object' && has(own, key) ? (own as Record<string, unknown>)[key] : undefined
    const usable = typeof written === 'string' && written.trim() !== '' && Array.from(written.matchAll(PLACEHOLDER)).every(([, name]) => has(all, name))
    const text = usable ? (written as string) : defaults[key] ?? ''
    return text.replace(PLACEHOLDER, (hole, name) => (has(all, name) ? String(all[name]) : hole))
  }
}
