import type { AiPorts } from '../../api/src/integrations/ports'
import { missingFrom } from '../../tests/support/product-types'
import type { Product, Products } from '../../tests/support/product-types'
import { NotRecorded } from '../../tests/support/recorded'

/** One of Sarvam's newer jobs. Until it is built nobody can have been asked, so it counts as not recorded. */
export function connected<P extends Product>(ai: AiPorts, name: P): Products[P] {
  const found = new Map<string, unknown>(Object.entries(ai)).get(name)
  if (missingFrom(found, name).length > 0) throw new NotRecorded(`${name} is not connected yet`)
  return found as Products[P]
}
