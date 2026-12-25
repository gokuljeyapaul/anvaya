import { safetyChoice, WrongSetting } from './choices'
import type { Settings } from './choices'
import { createFakeSafety } from './integrations/fake'
import type { FilesPort } from './integrations/ports'
import type { SafetyPort } from './integrations/safety-port'
import { createSarvamSafety } from './integrations/sarvam'

/** Who looks at whatever others may see, before they do. The rehearsal finds only marks that were planted. */
export function chooseSafety(settings: Settings, send: typeof fetch, files: Pick<FilesPort, 'read'>): SafetyPort {
  if (safetyChoice(settings) === 'rehearsal') return createFakeSafety()
  const apiKey = settings.SARVAM_API_KEY
  if (apiKey) return createSarvamSafety({ apiKey, send }, files)
  const problem = 'is missing. Without it nothing could be shared, because nobody could look at it first.'
  throw new WrongSetting('SARVAM_API_KEY', '', problem, `Missing setting: SARVAM_API_KEY ${problem}`)
}
