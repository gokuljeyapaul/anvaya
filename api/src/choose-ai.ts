import { createFakeAi } from './integrations/fake'
import type { AiPorts } from './integrations/ports'

export type AiSettings = Record<string, string | undefined>

/** Which provider does which job. Changing one is a setting, never a code change. */
export function chooseAi(_settings: AiSettings, _send: typeof fetch = fetch): AiPorts {
  return createFakeAi()
}
