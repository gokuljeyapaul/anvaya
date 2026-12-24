import type { Circle } from '@anvaya/shared'
import type { Call, Result } from '../../web/src/api/client'
import type { World } from './world'

export const ARJUN = { name: 'Arjun', email: 'arjun@example.com', password: 'murukku-1996', language: 'en-IN' } as const
export const FAMILY = {
  name: 'Raman family',
  teller: { name: 'Raman', callName: 'Appa', language: 'ta-IN' },
} as const

/** The data from a call that must have worked. */
export function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`Expected success, got ${result.error}`)
  return result.data
}

export async function arjunStartsACircle(world: World): Promise<{ arjun: Call; circle: Circle }> {
  const arjun = world.browser()
  must(await arjun('signUp', ARJUN))
  return { arjun, circle: must(await arjun('startCircle', FAMILY)) }
}
