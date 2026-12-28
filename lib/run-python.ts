// Runs Python in the reader's browser (Pyodide, Python compiled to WebAssembly), inside a web worker so the page
// never freezes. It is downloaded only when someone presses Run.
//
// Our library, `machine`, is public/library/machine.json. To make it again after the library changes:
//   python3 ../visual-machines-lib/tools/make_cards_only.py ../visual-machines-lib <a new folder> public/library/machine.json

const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/'
const WORKER = `
let py;
self.onmessage = async (e) => {
  const { code, files } = e.data;
  try {
    if (!py) {
      self.postMessage({ status: 'Loading Python (first run only, about 10 MB)…' });
      importScripts('${PYODIDE}pyodide.js');
      py = await loadPyodide();
    }
    self.postMessage({ status: 'Running the code…' });
    for (const [path, text] of Object.entries(files)) {
      py.FS.mkdirTree('/repo/' + path.slice(0, path.lastIndexOf('/') + 1));
      py.FS.writeFile('/repo/' + path, text);
    }
    py.runPython("import os, sys; os.chdir('/repo'); '/repo' in sys.path or sys.path.insert(0, '/repo')");
    let out = '';
    py.setStdout({ batched: (s) => { out += s + '\\n'; } });
    py.setStderr({ batched: (s) => { out += s + '\\n'; } });
    const g = py.toPy({ __name__: '__main__' });
    try { await py.runPythonAsync(code, { globals: g }); } finally { g.destroy(); }
    self.postMessage({ done: out });
  } catch (err) {
    self.postMessage({ failed: String((err && err.message) || err) });
  }
};
`

export type Ran = {
  ok: boolean
  out: string
  /** the reader's line that Python stopped at */
  line?: number
}

// one worker for the page, so Python loads once; a run waits for the one before it
let worker: Worker | null = null
let library: Promise<Record<string, string>> | null = null
let queue: Promise<unknown> = Promise.resolve()
const STOPPED: Ran = { ok: false, out: 'Stopped.' }

function getLibrary() {
  library ??= fetch('/library/machine.json')
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return r.json()
    })
    .catch((err) => {
      library = null // try again on the next press
      throw err
    })
  return library
}

function report(trace: string): Ran {
  // leave out Python's own inner lines above the reader's
  const at = trace.indexOf('File "<exec>"')
  const lines = trace.match(/File "<exec>", line \d+/g)
  return {
    ok: false,
    out: at < 0 ? trace : `Python stopped:\n  ${trace.slice(at).replace('File "<exec>", ', 'at ')}`,
    line: lines ? Number(lines[lines.length - 1].split(' ').pop()) : undefined,
  }
}

async function start(code: string, onStatus: (status: string) => void, signal: AbortSignal): Promise<Ran> {
  if (signal.aborted) return STOPPED
  let files: Record<string, string> = {}
  if (/^from machine import/m.test(code)) {
    onStatus('Getting the library…')
    try {
      files = await getLibrary()
    } catch (err) {
      return { ok: false, out: `Could not get the library: ${err instanceof Error ? err.message : err}. Check your connection and run again.` }
    }
  }
  if (signal.aborted) return STOPPED
  worker ??= new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })))
  const w = worker
  return new Promise<Ran>((resolve) => {
    const end = (ran: Ran) => {
      signal.removeEventListener('abort', kill)
      w.onmessage = null
      resolve(ran)
    }
    // code the reader can change may loop for ever: stopping ends its worker, and Python loads afresh next time
    const kill = () => {
      w.terminate()
      if (worker === w) worker = null
      end(STOPPED)
    }
    signal.addEventListener('abort', kill)
    w.onmessage = (e) => {
      if (e.data.status) onStatus(e.data.status)
      else end('done' in e.data ? { ok: true, out: e.data.done } : report(e.data.failed))
    }
    w.postMessage({ code, files })
  })
}

/** One run. `stop` ends it, whether it is waiting its turn, fetching the library or running. */
export function runPython(code: string, onStatus: (status: string) => void): { done: Promise<Ran>; stop: () => void } {
  const cancel = new AbortController()
  const run = queue.then(() => start(code, onStatus, cancel.signal))
  queue = run
  // a stop is answered at once, also by a run that is still waiting behind another
  const stopped = new Promise<Ran>((resolve) => cancel.signal.addEventListener('abort', () => resolve(STOPPED)))
  return { done: Promise.race([run, stopped]), stop: () => cancel.abort() }
}
