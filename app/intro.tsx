import fs from 'node:fs'
import path from 'node:path'
import Link from 'next/link'

const read = (file: string) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/lessons', file), 'utf8'))

/** Where the lessons are taught, and each lesson with its article when there is one. Read while the site is built. */
export function lessonList() {
  const index: { series?: { name: string; href: string }; lessons: string[] } = read('index.json')
  const lessons: { lesson: string; article?: string }[] = index.lessons.map(read)
  return { series: index.series, lessons }
}

export const headline = 'Visual Machines: see how a tiny language model guesses'

/** What the page says before the lab has loaded. It is in the HTML, so search engines and link previews can read it. */
export function Intro() {
  const { lessons } = lessonList()
  return (
    <>
      <h1 className="text-2xl font-medium">{headline}</h1>
      <p className="mt-4 text-muted">
        An interactive visualization of tiny language models, running in your browser. Type a few letters, watch the
        machine guess the next one, step through every number and change the weights.
      </p>
      <h2 className="mt-8 font-medium">Lessons</h2>
      <ul className="mt-2 list-disc pl-5">
        {lessons.map((l) => (
          <li key={l.lesson}>{l.article ? <a className="underline" href={l.article}>{l.lesson}</a> : l.lesson}</li>
        ))}
      </ul>
      <p className="mt-4"><Link className="underline" href="/docs">Docs: the lab, the lessons and your own model</Link></p>
    </>
  )
}
