import { PageFrame } from '../../components/layout/PageFrame'
import { en } from '../../copy/en'

interface AnswerScreenProps {
  token: string | null
}

export function AnswerScreen({ token: _ }: AnswerScreenProps) {
  return (
    <PageFrame>
      <div className="stub">
        <h2>{en.pages.answer}</h2>
      </div>
    </PageFrame>
  )
}
