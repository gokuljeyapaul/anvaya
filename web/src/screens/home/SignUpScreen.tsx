import { PageFrame } from '../../components/layout/PageFrame'
import { en } from '../../copy/en'

export function SignUpScreen() {
  return (
    <PageFrame>
      <div className="stub">
        <h2>{en.pages.signUp}</h2>
        <p>{en.name}</p>
      </div>
    </PageFrame>
  )
}
