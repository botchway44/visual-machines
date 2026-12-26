import { Playground } from '@/components/lab'
import { released } from '@/lib/articles'

export default function Page() {
  return <Playground released={released()} />
}
