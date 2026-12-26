'use client'

// Starts a worker for one set of files and hands back what it has found.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Answer, Ask, ModelInfo, Reading } from '@/lib/model-messages'
import type { RealFiles } from '@/lib/real-store'

export function useModel(files: RealFiles) {
  const worker = useRef<Worker | null>(null)
  const [info, setInfo] = useState<ModelInfo | null>(null)
  const [reading, setReading] = useState<Reading | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const made = new Worker(new URL('../../lib/model.worker.ts', import.meta.url))
    worker.current = made
    made.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.type === 'ready') setInfo(data.info)
      else if (data.type === 'reading') setReading(data.reading)
      else setError(data.message)
    }
    made.onerror = () => setError('The model could not be started in this browser.')
    made.postMessage({ type: 'load', files } satisfies Ask)
    return () => {
      made.terminate()
      worker.current = null
      setInfo(null)
      setReading(null)
      setError('')
    }
  }, [files])

  const read = useCallback((text: string) => worker.current?.postMessage({ type: 'read', text } satisfies Ask), [])
  return { info, reading, error, read }
}
