import { Lab } from '@/components/lab'
import { Intro } from './intro'

export const metadata = { alternates: { canonical: '/' } }

export default function Page() {
  return <Lab intro={<Intro />} />
}
