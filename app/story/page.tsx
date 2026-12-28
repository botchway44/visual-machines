import fs from 'node:fs'
import path from 'node:path'
import { StoryScreen } from '@/components/lab/story'
import type { Story } from '@/lib/story'

export const metadata = { title: 'The story: how a tiny machine guesses', alternates: { canonical: '/story' } }

export default function Page() {
  const story = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/story/cook.json'), 'utf8')) as Story
  return <StoryScreen story={story} />
}
