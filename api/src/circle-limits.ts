import { settingOr } from './choices'
import type { Settings } from './choices'

export const PEOPLE_MAX = 15
export const CORE_MAX = 5
/** A circle starts with whoever makes it and the first person they ask. */
const SMALLEST_CIRCLE = 2

export function circleLimitsIn(settings: Settings): { circlePeopleMax: number; circleCoreMax: number } {
  const circlePeopleMax = wholeNumber(settings, 'CIRCLE_PEOPLE_MAX', PEOPLE_MAX, SMALLEST_CIRCLE)
  const circleCoreMax = wholeNumber(settings, 'CIRCLE_CORE_MAX', Math.min(CORE_MAX, circlePeopleMax), 1)
  if (circleCoreMax > circlePeopleMax) {
    throw new Error(
      `CIRCLE_CORE_MAX=${String(circleCoreMax)} is more than the ${String(circlePeopleMax)} a circle holds.`,
    )
  }
  return { circlePeopleMax, circleCoreMax }
}

function wholeNumber(settings: Settings, name: string, otherwise: number, least: number): number {
  const wanted = settingOr(settings, name, String(otherwise))
  const number = Number(wanted)
  if (/^\d+$/.test(wanted) && Number.isSafeInteger(number) && number >= least) return number
  throw new Error(`${name}=${wanted} must be a whole number, ${String(least)} or more.`)
}
