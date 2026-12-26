'use client'

// The quiet "Architecture" button under the guesses, and the panel it opens.

import { useState } from 'react'
import type { Model, TokenModel } from '@/lib/types'
import { ArchitectureDiagram } from './diagram'
import css from './lab.module.css'
import { Modal } from './walk'

export function ArchitectureButton({ model }: { model: Model | TokenModel }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className={css.openAs} style={{ justifyContent: 'center' }}>
        <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>Architecture</button>
      </div>
      {open && (
        <Modal title={`${model.name}: how it is built`} side onClose={() => setOpen(false)}>
          <ArchitectureDiagram model={model} />
        </Modal>
      )}
    </>
  )
}
