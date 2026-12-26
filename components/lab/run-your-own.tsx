import css from './playground.module.css'

const REPO = 'https://github.com/botchway44/llm-from-scratch'

/** How to train one of these machines at home and look at it here. */
export function RunYourOwn() {
  return (
    <details className={css.files}>
      <summary>Train one on your own computer</summary>
      <p className={css.note}>
        Training these machines is too slow for a web page. On your computer it takes about a minute. You need two free
        programs: <a href="https://www.python.org/downloads/">Python 3</a> and{' '}
        <a href="https://git-scm.com/downloads">Git</a>. No Python libraries.
      </p>
      <p className={css.note}>Open a terminal (on Windows: PowerShell) and type these lines, one at a time:</p>
      <pre className={css.code} tabIndex={0} data-scroll>{`git clone ${REPO}
cd llm-from-scratch
python3 playground_export.py answer`}</pre>
      <p className={css.note}>
        On Windows, write <code>py</code> in place of <code>python3</code>. In place of <code>answer</code> you can write{' '}
        <code>write</code>, <code>who-chased</code> or <code>four-heads</code>. When it finishes, you have a file such as{' '}
        <code>playground-answer.json</code>. Upload it above, under “Upload or download weights”.
      </p>
      <p className={css.note}>
        These scripts are added to <a href={REPO}>the code repository</a> when the attention and transformer articles are
        published.
      </p>
    </details>
  )
}
