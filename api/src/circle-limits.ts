import { wholeNumber, WrongSetting } from './choices'
import type { Settings } from './choices'
import type { CircleLimits } from './core/circles'

const PEOPLE_MAX = 15
const CORE_MAX = 5
const EACH_MAX = 30
/** A circle starts with whoever makes it and the first person they ask. */
const SMALLEST_CIRCLE = 2

interface InSettings {
  circlePeopleMax: number
  circleCoreMax: number
  circlesPerPersonMax: number
}

/** Ours, wherever nothing else was chosen. */
export const circleLimits = (chosen: Partial<InSettings>): CircleLimits => ({
  people: chosen.circlePeopleMax ?? PEOPLE_MAX,
  core: chosen.circleCoreMax ?? CORE_MAX,
  each: chosen.circlesPerPersonMax ?? EACH_MAX,
})

export function circleLimitsIn(settings: Settings): InSettings {
  const circlePeopleMax = wholeNumber(settings, 'CIRCLE_PEOPLE_MAX', PEOPLE_MAX, SMALLEST_CIRCLE)
  const circleCoreMax = wholeNumber(settings, 'CIRCLE_CORE_MAX', Math.min(CORE_MAX, circlePeopleMax), 1)
  if (circleCoreMax > circlePeopleMax) {
    const problem = `is more than the ${String(circlePeopleMax)} a circle holds.`
    throw new WrongSetting('CIRCLE_CORE_MAX', String(circleCoreMax), problem)
  }
  const circlesPerPersonMax = wholeNumber(settings, 'CIRCLES_PER_PERSON_MAX', EACH_MAX, 1)
  return { circlePeopleMax, circleCoreMax, circlesPerPersonMax }
}
