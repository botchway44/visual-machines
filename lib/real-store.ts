// Real models are big, so the files the reader hands over are kept in their own browser (IndexedDB)
// and are still in the list after a reload. Nothing is sent anywhere.

export type RealFiles = { name: string; weights: File; words: File; config: File; recipe?: File }

function store<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((done, fail) => {
    const open = indexedDB.open('visual-machines-models', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('models', { keyPath: 'name' })
    open.onerror = () => fail(open.error)
    open.onsuccess = () => {
      const db = open.result
      const going = db.transaction('models', mode)
      const asked = act(going.objectStore('models'))
      going.oncomplete = () => { db.close(); done(asked.result) }
      going.onerror = going.onabort = () => { db.close(); fail(going.error) }
    }
  })
}

export const keepReal = (files: RealFiles) => store('readwrite', (s) => s.put(files))
export const keptReals = () => store<RealFiles[]>('readonly', (s) => s.getAll())
export const forgetReal = (name: string) => store('readwrite', (s) => s.delete(name))

/** Show a real model on its own screen. */
export const openReal = (files: RealFiles) => window.dispatchEvent(new CustomEvent('pg-real', { detail: files }))
