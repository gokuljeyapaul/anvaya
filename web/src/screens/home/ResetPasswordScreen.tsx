import { PageFrame } from '../../components/layout/PageFrame'
import { en } from '../../copy/en'

interface ResetPasswordScreenProps {
  token: string | null
}

export function ResetPasswordScreen({ token: _ }: ResetPasswordScreenProps) {
  return (
    <PageFrame>
      <div className="stub">
        <h2>{en.pages.resetPassword}</h2>
      </div>
    </PageFrame>
  )
}
