import type { Language } from '@anvaya/shared'
import { it } from 'vitest'
import { noteRules } from './covered'
import { NEEDS, onlyWithItsNeeds } from './place'
import type { Need, Place } from './place'
import { goesHome, joins, joinsWithPasskey, opensAccount, opensAccountWithPasskey, phoneIn } from './person'
import type { Around, Person } from './person'
import type { Phone } from './phone'
import { expectOnly } from './seen-by'
import type { Thing } from './seen-by'

export interface Journey extends Around {
  /** Tells what happens next, in words for anybody. When something goes wrong, all that was told goes with it. */
  say: (what: string) => void
  /** A phone that nobody is signed in on. */
  phone: (of?: string, link?: string) => Phone
  /** Everybody with an account, whatever became of them. */
  everybody: Person[]
  arrives: (name: string, language?: Language) => Promise<Person>
  arrivesWithPasskey: (name: string, language?: Language) => Promise<Person>
  joins: (name: string, invitation: string, byEmail?: boolean) => Promise<Person>
  joinsWithPasskey: (name: string, invitation: string) => Promise<Person>
  /** Asks everybody in the journey, and somebody who isn't signed in. Whoever isn't named must not see it. */
  onlyTheseSee: (thing: Thing, who: Phone[]) => Promise<void>
}

interface About {
  /** The numbers of the rules in SPEC.md that it shows. */
  rules: string[]
  needs?: Need[]
}
type Tells = (journey: Journey) => Promise<void>

/** With others beside it, and a database far away. */
const LONG = 300_000
const some = () => crypto.getRandomValues(new Uint16Array(1))[0]?.toString(16) ?? '0'

export function journeyIn(place: Place, onSay: (what: string) => void = () => undefined): Journey {
  const around: Around = { place, home: `2001:db8:${some()}:${some()}::1`, run: crypto.randomUUID().slice(0, 8) }
  const everybody: Person[] = []
  const stranger = phoneIn(around, 'somebody signed out')
  const comes = async (coming: Promise<Person>) => {
    const person = await coming
    everybody.push(person)
    return person
  }
  return {
    ...around,
    say: onSay,
    everybody,
    phone: (of = 'a new phone', link) => phoneIn(around, of, link),
    arrives: (name, language) => comes(opensAccount(around, name, language)),
    arrivesWithPasskey: (name, language) => comes(opensAccountWithPasskey(around, name, language)),
    joins: (name, invitation, byEmail) => comes(joins(around, name, invitation, byEmail)),
    joinsWithPasskey: (name, invitation) => comes(joinsWithPasskey(around, name, invitation)),
    onlyTheseSee: (thing, who) => place.eventually(() => expectOnly(thing, who, [...everybody, stranger])),
  }
}

/** Where every journey of this run happens. */
export interface Setting {
  opens: () => Promise<Place>
  /** Whether what was made has to be taken away again. */
  staysAfterwards: boolean
  /** A folder for what every journey leaves behind. The next release is tried on it. */
  keepsIn?: string | undefined
  tells: boolean
  /** Only collects the journeys, for whoever wants them in another order. */
  collects?: boolean
}
let setting: Setting | undefined
export const setOutFrom = (chosen: Setting) => {
  setting = chosen
}

/** The journeys that were only collected, those with one of these names before the others. */
export function collected(first: string[]): { name: string; run: () => void }[] {
  const isFirst = ({ name }: { name: string }) => first.includes(name)
  return [...waiting.filter(isFirst), ...waiting.filter((one) => !isFirst(one))]
}
const waiting: { name: string; run: () => void }[] = []

/** One use case from beginning to end, told as it happens. */
export function journey(title: string, { rules, needs = [] }: About, tells: Tells): void {
  noteRules(rules)
  const name = `${title} (${rules.join(', ')})`
  const run = () => {
    it(
      name,
      async (context) => {
        if (!setting) throw new Error('Journeys are run by all.test.ts')
        const place = await setting.opens()
        const missing = needs.filter((need) => !place.has.has(need)).map((need) => NEEDS[need])
        if (missing.length > 0) context.skip(`Left out here, because ${missing.join(', and ')}.`)

        const told: string[] = []
        const wrong: unknown[] = []
        const journey = journeyIn(onlyWithItsNeeds(place, needs), (what) => told.push(what))
        try {
          await tells(journey)
          place.isWell()
          await keeps(place, setting.keepsIn)
        } catch (error) {
          if (error instanceof Error) error.message = `${asList(told)}\n\nand then: ${error.message}`
          wrong.push(error)
        }
        if (setting.tells) process.stdout.write(`\n${title}\n${asList(told)}\n`)
        if (setting.staysAfterwards)
          await goesHome(journey, journey.everybody).catch((error: unknown) => wrong.push(error))
        if (wrong.length > 1) throw new AggregateError(wrong, wrong.map(String).join('\n\n'))
        if (wrong.length > 0) throw wrong[0]
      },
      LONG,
    )
  }
  if (setting?.collects) waiting.push({ name, run })
  else run()
}

const keeps = async (place: Place, folder?: string) => {
  if (folder) await place.keepsIn?.(`${folder}/${crypto.randomUUID()}.tar`)
}

const asList = (told: string[]) => told.map((what) => `  · ${what}`).join('\n')
