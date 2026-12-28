import { StoryScreen } from '@/components/lab/story'
import { readStories } from '@/lib/story-files'

export const metadata = { title: 'The story: how a tiny machine guesses', alternates: { canonical: '/story' } }

export default function Page() {
  return <StoryScreen stories={readStories()} />
}
