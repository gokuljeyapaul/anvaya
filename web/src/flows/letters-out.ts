import type { Delivery, Letter, Member } from '@anvaya/shared'
import type { Call, Result } from '../api/client'
import { createPage } from './page'
import type { PageFlow } from './page'
import { together } from './together'

export interface LetterOut {
  /** `canTakeBack(letter)` is for the button. */
  letter: Letter
  /** Only those it hasn't reached, the first to get it first. */
  travelsTo: Delivery[]
}

export interface LettersOut {
  /** The first to land comes first. */
  letters: LetterOut[]
  /** Everybody in their circles, for `nameIn`. */
  members: Member[]
}

const LOOK_EVERY_MS = 60_000
const PAGE = 50
/** Far more than anybody writes in the year that a letter can take. */
const MOST_PAGES = 20

/** What somebody sent that hasn't arrived everywhere. What travels to them is in `useHome`, as `envelopes`. */
export function createLettersOut(call: Call): PageFlow<LettersOut> {
  return createPage(async () => {
    const all = await together(allLetters(call), call('seeCircles', {}))
    if (!all.ok) return all
    const [letters, circles] = all.data
    const members = new Map(circles.items.flatMap((circle) => circle.members).map((member) => [member.id, member]))
    return { ok: true, data: { letters: onTheirWay(letters), members: [...members.values()] } }
  }, LOOK_EVERY_MS)
}

/** The backend can't be asked for only these, and one for a day far away may have been sent long ago. */
async function allLetters(call: Call): Promise<Result<Letter[]>> {
  const letters: Letter[] = []
  let before: string | undefined
  for (let n = 0; n < MOST_PAGES; n += 1) {
    const page = await call('seeLetters', { limit: PAGE, ...(before !== undefined && { before }) })
    if (!page.ok) return page
    letters.push(...page.data.items)
    if (page.data.next === null) break
    before = page.data.next
  }
  return { ok: true, data: letters }
}

const byDay = (one: Delivery, other: Delivery) => one.landsAt.localeCompare(other.landsAt)
const isTravelling = ({ status }: Delivery) => status === 'on_its_way' || status === 'waits_for_you'

function onTheirWay(letters: Letter[]): LetterOut[] {
  return letters
    .map((letter) => ({ letter, travelsTo: (letter.deliveries ?? []).filter(isTravelling).toSorted(byDay) }))
    .filter(({ travelsTo }) => travelsTo.length > 0)
    .toSorted((one, other) => firstDay(one).localeCompare(firstDay(other)))
}

const firstDay = ({ travelsTo: [first] }: LetterOut) => first?.landsAt ?? ''
