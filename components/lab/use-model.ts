'use client'

// Starts a worker for one set of files and hands back what it has found.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Answer, Ask, ModelInfo, Reading } from '@/lib/model-messages'
import { keepReal, type RealFiles } from '@/lib/real-store'

export function useModel(files: RealFiles) {
  const worker = useRef<Worker | null>(null)
  const [info, setInfo] = useState<ModelInfo | null>(null)
  const [reading, setReading] = useState<Reading | null>(null)
  const [error, setError] = useState('')
  /** the worker itself did not start, or broke: only a reload helps */
  const [broken, setBroken] = useState(false)

  useEffect(() => {
    const made = new Worker(new URL('../../lib/model.worker.ts', import.meta.url))
    worker.current = made
    made.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.type === 'ready') {
        setInfo(data.info)
        // only files that work are kept; a private window or a full disk just means they are not
        keepReal(files).catch(() => {})
      } else if (data.type === 'reading') {
        setReading(data.reading)
        setError('')
      }
      else setError(data.message)
    }
    made.onerror = () => {
      setBroken(true)
      setError('The model could not be started. The site may have been updated while this page was open. Reload the page and try again.')
    }
    made.postMessage({ type: 'load', files } satisfies Ask)
    return () => {
      made.terminate()
      worker.current = null
      setInfo(null)
      setReading(null)
      setError('')
      setBroken(false)
    }
  }, [files])

  const read = useCallback((text: string, extra: number[]) => worker.current?.postMessage({ type: 'read', text, extra } satisfies Ask), [])
  return { info, reading, error, broken, read }
}
