// Runs Python in the reader's browser (Pyodide, Python compiled to WebAssembly), inside a web worker so the page
// never freezes. It is downloaded only when someone presses Run.
//
// Code that says `from machine import …` gets our library as anyone does: `visual-machines` from PyPI.

const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/'
// a fixed version, so that the code shown keeps giving the numbers on the screen
const LIBRARY = 'visual-machines==0.1.0'
const WORKER = `
let py;
let got;
self.onmessage = async (e) => {
  const { code } = e.data;
  try {
    if (!py) {
      self.postMessage({ status: 'Loading Python (first run only, about 10 MB)…' });
      importScripts('${PYODIDE}pyodide.js');
      py = await loadPyodide();
    }
    if (!got && /^from machine import/m.test(code)) {
      self.postMessage({ status: 'Getting the library…' });
      try {
        await py.loadPackage('micropip');
        await py.pyimport('micropip').install('${LIBRARY}');
        got = true;
      } catch (err) {
        console.error(err);
        self.postMessage({ failed: 'Could not get the library. Check your connection and run again.' });
        return;
      }
    }
    self.postMessage({ status: 'Running the code…' });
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
let queue: Promise<unknown> = Promise.resolve()
const STOPPED: Ran = { ok: false, out: 'Stopped.' }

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
    w.postMessage({ code })
  })
}

/** One run. `stop` ends it, whether it is waiting its turn, getting the library or running. */
export function runPython(code: string, onStatus: (status: string) => void): { done: Promise<Ran>; stop: () => void } {
  const cancel = new AbortController()
  const run = queue.then(() => start(code, onStatus, cancel.signal))
  queue = run
  // a stop is answered at once, also by a run that is still waiting behind another
  const stopped = new Promise<Ran>((resolve) => cancel.signal.addEventListener('abort', () => resolve(STOPPED)))
  return { done: Promise.race([run, stopped]), stop: () => cancel.abort() }
}
