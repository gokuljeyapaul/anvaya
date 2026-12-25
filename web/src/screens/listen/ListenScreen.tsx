import type { Thread } from '@anvaya/shared'
import { PageFrame } from '../../components/layout/PageFrame'
import { en } from '../../copy/en'

interface ListenScreenProps {
  thread: Thread
}

export function ListenScreen({ thread: _ }: ListenScreenProps) {
  return (
    <PageFrame>
      <div className="stub">
        <h2>{en.pages.listen}</h2>
      </div>
    </PageFrame>
  )
}
