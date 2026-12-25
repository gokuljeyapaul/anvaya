import { PageFrame } from '../../components/layout/PageFrame'
import { en } from '../../copy/en'

interface SignInScreenProps {
  then: string
}

export function SignInScreen({ then: _ }: SignInScreenProps) {
  return (
    <PageFrame>
      <div className="stub">
        <h2>{en.pages.signIn}</h2>
        <p>{en.name}</p>
      </div>
    </PageFrame>
  )
}
