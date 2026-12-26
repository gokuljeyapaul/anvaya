import type { SafetyTrouble } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { SignInForm } from './sign-in-form'

export function SafetyTroubleNote({ why, again }: { why: SafetyTrouble | null; again?: (() => void) | undefined }) {
  const [{ words: copy, langs }] = useLanguage()
  if (why === null) return null
  return (
    <>
      <p role="alert" lang={langs.safety.trouble[why]}>
        {copy.safety.trouble[why]}
      </p>
      {why === 'signed_out' && <SignInForm done={() => again?.()} />}
    </>
  )
}
