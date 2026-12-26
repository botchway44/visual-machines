import katex from 'katex'
import 'katex/dist/katex.min.css'
import { memo } from 'react'
import css from './playground.module.css'

/** One formula. A broken one is shown as its source, never a crash. Wide ones scroll inside their own box. */
export const Tex = memo(function Tex({ tex }: { tex: string }) {
  const html = katex.renderToString(tex, { displayMode: true, throwOnError: false })
  return <div className={css.tex} data-scroll="" tabIndex={0} role="group" aria-label="Formula" dangerouslySetInnerHTML={{ __html: html }} />
})
