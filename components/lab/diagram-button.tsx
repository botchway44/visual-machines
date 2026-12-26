'use client'

// The quiet "Architecture" button under the guesses, and the panel it opens.

import { useState } from 'react'
import type { Model, TokenModel } from '@/lib/types'
import { ArchitectureDiagram } from './diagram'
import css from './diagram.module.css'
import { Modal } from './walk'

export function ArchitectureButton({ model }: { model: Model | TokenModel }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={css.open} aria-haspopup="dialog" onClick={() => setOpen(true)}>Architecture</button>
      {open && (
        <Modal title={`${model.name}: how it is built`} side onClose={() => setOpen(false)}>
          <ArchitectureDiagram model={model} />
        </Modal>
      )}
    </>
  )
}
