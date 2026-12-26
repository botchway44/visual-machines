'use client'

// The quiet "Architecture" button under the guesses, and the panel it opens.

import { useState, type ReactNode } from 'react'
import type { Model, TokenModel } from '@/lib/types'
import { ArchitectureDiagram } from './diagram'
import css from './lab.module.css'
import { Modal } from './walk'

/** `children` are the other buttons that share its row. */
export function ArchitectureButton({ model, children }: { model: Model | TokenModel; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className={css.openAs} style={{ justifyContent: 'center' }}>
        <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>Architecture</button>
        {children}
      </div>
      {open && (
        <Modal title={`${model.name}: how it is built`} side onClose={() => setOpen(false)}>
          <ArchitectureDiagram model={model} />
        </Modal>
      )}
    </>
  )
}
