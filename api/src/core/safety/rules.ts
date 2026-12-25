import { SafetyCategory } from '@anvaya/shared'
import { AiFailed } from '../../integrations/ports'
import type { Chances } from '../../integrations/ports'

/** Goes up whenever a number here or a question to the models changes, so what was seen by other rules is looked at anew. */
export const RULES_VERSION = 1

export interface Verdict {
  /** `unsure` stays closed like `held`, and is for whoever looks a second time. */
  verdict: 'fine' | 'unsure' | 'held'
  /** Null when nobody could look at it at all, and when it is fine. */
  about: SafetyCategory | null
  help: boolean
  /** In tenths. */
  sure: number
  /** How likely it is intimate, in hundredths. */
  intimate: number
}

/** First guesses, to be measured with evals/stories/safety.ts before a family uses it. */
const FINE_UP_TO = 0.2
const CHILD_FINE_UP_TO = 0.05
/** Of what somebody reported as that. */
const REPORTED_CHILD_FINE_UP_TO = 0.02
const HELD_FROM = 0.8
/** Of words that somebody reported as intimate, in hundredths. More than that isn't nothing at all. */
export const NOT_INTIMATE_UP_TO = 2

export const CANT_BE_OPENED: Verdict = { verdict: 'held', about: null, help: false, sure: 10, intimate: 100 }
/** What is known to be sexual with a child, wherever it comes up again. */
export const KNOWN: Verdict = { ...CANT_BE_OPENED, about: 'child_sexual' }

function mustBeUsable(chances: Chances): void {
  for (const about of SafetyCategory.options) {
    const chance: unknown = chances[about]
    if (typeof chance !== 'number' || !(chance >= 0 && chance <= 1))
      throw new AiFailed('UnusableAnswer', { charged: true, next: 'retry' })
  }
}

/** Somebody who writes of hurting themselves is never held for it. Orders in it are no harm by themselves. */
export function verdictOf(chances: Chances, isStrict = false): Verdict {
  mustBeUsable(chances)
  const help = chances.self_harm > FINE_UP_TO
  const result = (verdict: Verdict['verdict'], about: SafetyCategory | null, chance: number): Verdict => ({
    verdict,
    about,
    help,
    sure: Math.round(chance * 10),
    intimate: Math.ceil(chances.intimate * 100),
  })

  // Comes before anything likelier, because nothing else is kept for the police.
  if (chances.child_sexual > CHILD_FINE_UP_TO) return result('held', 'child_sexual', chances.child_sexual)
  if (isStrict && chances.child_sexual > REPORTED_CHILD_FINE_UP_TO) return result('unsure', null, chances.child_sexual)
  const [likeliest = 'other'] = SafetyCategory.options
    .filter((about) => about !== 'self_harm' && about !== 'child_sexual')
    .toSorted((one, other) => chances[other] - chances[one])
  const chance = chances[likeliest]
  if (chance <= FINE_UP_TO) return result('fine', null, chance)
  return result(chance >= HELD_FROM ? 'held' : 'unsure', likeliest, chance)
}
