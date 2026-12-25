import { PageFrame } from '../../components/layout/PageFrame'
import { en } from '../../copy/en'

interface JoinScreenProps {
  token: string | null
}

export function JoinScreen({ token: _ }: JoinScreenProps) {
  return (
    <PageFrame>
      <div className="stub">
        <h2>{en.pages.join}</h2>
      </div>
    </PageFrame>
  )
}
