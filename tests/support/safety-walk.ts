import type { SafetyCategory } from '@anvaya/shared'
import { relativeIn, send } from './circles'
import type { Someone } from './circles'
import { jpeg } from './made/jpeg'
import { sends } from './media'
import { must } from './people'
import { decide, dispute, postOf, report, safeFamily, seeCase, takeBackReport, twoAdmins } from './safety'
import type { SafeFamily } from './safety'
import { Rules, TEXTS } from './safety-rules'
import type { Text, Who } from './safety-rules'
import { changePost, seePost, writes } from './timelines'

export type Step =
  | { do: 'says'; text: Text }
  | { do: 'reports'; who: Who; as: SafetyCategory }
  | { do: 'takes back'; who: Who }
  | { do: 'disputes' }
  | { do: 'admin'; says: 'open' | 'closed' }
  /** What an admin answered about other words before, answered once more. */
  | { do: 'admin again'; says: 'open' | 'closed' }
export const inWords = (step: Step) => Object.values(step).join(' ')

export interface Stage extends SafeFamily {
  kavya: Someone
  lakshmi: Someone
}
/** Kavya only ever looks. */
export async function stage(): Promise<Stage> {
  const family = await safeFamily({ safetyPersonDailyPaise: 1e6, safetyDailyLimitPaise: 1e7 })
  const kavya = await relativeIn(family.world, family.circle, 'Kavya')
  const { first: lakshmi } = await twoAdmins(family.world)
  await family.world.settle()
  return { ...family, kavya, lakshmi }
}

/** One post, and what the rules say about it. Every step says whether it could be done. */
class Walk {
  private readonly reports = new Map<Who, string>()
  constructor(
    private readonly on: Stage,
    private readonly id: string,
    private readonly rules: Rules,
  ) {}

  async takes(step: Step): Promise<boolean> {
    if (step.do === 'says') return this.says(step.text)
    if (step.do === 'reports') return this.isReported(step.who, step.as)
    if (step.do === 'takes back') return this.takesBack(step.who)
    if (step.do === 'disputes') return this.disputes()
    return this.admin(step.says, await (step.do === 'admin' ? this.caseNow() : this.caseBefore()))
  }
  private async says(text: Text) {
    if (text === this.rules.now) return false
    must(await changePost(this.on.arjun.call, this.id, { text: TEXTS[text] }))
    this.rules.says(text)
    return true
  }
  private async isReported(who: Who, as: SafetyCategory) {
    const done = await report(this.on[who].call, postOf(this.id), as)
    if (!done.ok) return false
    this.reports.set(who, done.data.id)
    this.rules.reports(who, as)
    return true
  }
  private async takesBack(who: Who) {
    const taken = this.reports.get(who)
    if (taken === undefined) return false
    must(await takeBackReport(this.on[who].call, taken))
    this.reports.delete(who)
    this.rules.said.delete(who)
    return true
  }
  private async disputes() {
    if (!('check' in must(await seePost(this.on.arjun.call, this.id)))) return false
    const before = await this.disputesSoFar()
    must(await dispute(this.on.arjun.call, postOf(this.id)))
    const isHeard = (await this.disputesSoFar()) !== before
    if (!isHeard && this.rules.mustHearDispute()) throw new Error('Nobody heard a dispute')
    if (!isHeard) return false
    this.rules.disputes()
    return true
  }
  private async disputesSoFar() {
    const { rows } = await this.on.world.db.query<{ so: number }>(
      'select coalesce(sum(disputes), 0)::int as so from admin_case where thing_id = $1',
      [this.id],
    )
    return rows[0]?.so
  }
  private async admin(says: 'open' | 'closed', found?: { id: string }) {
    const { call } = this.on.lakshmi
    if (!found) return false
    const looked = await send<{ words: string }>(call, 'lookAtCase', { caseId: found.id, mayShowAChild: true })
    if (!looked.ok || !(await seeCase(call, found.id)).ok || !(await decide(call, found.id, says)).ok) return false
    const about = (Object.keys(TEXTS) as Text[]).find((text) => TEXTS[text] === looked.data.words)
    if (!about) throw new Error('A case about nothing that was said')
    this.rules.admin(says, about)
    return true
  }
  private async caseBefore() {
    const { rows } = await this.on.world.db.query<{ id: string }>(
      `select admin_case.id from admin_case join safety_check looked using (thing_id)
        where thing_id = $1 and looked.content <> admin_case.content and why = 'child' and decision <> 'waiting'
        order by admin_case.opened_at limit 1`,
      [this.id],
    )
    return rows[0]
  }
  private async caseNow() {
    const { rows } = await this.on.world.db.query<{ id: string; isOpen: boolean }>(
      `select admin_case.id, why <> 'child' or decision <> 'waiting' or stands is not distinct from 'open' as "isOpen"
         from admin_case join safety_check looked using (thing_id)
        where thing_id = $1 and (looked.content = admin_case.content or (why = 'child' and decision = 'waiting'))
        order by 2, admin_case.opened_at desc`,
      [this.id],
    )
    return rows[0]
  }

  /** What goes against the rules now, or null. */
  async wrong(): Promise<string | null> {
    const isOpen = (await seePost(this.on.kavya.call, this.id)).ok
    if (!isOpen) return this.rules.mayStayClosed() ? null : 'closed, and nobody has a reason'
    const why = this.rules.mustStayClosed()
    if (why) return `open, although ${why}`
    return (await this.caseNow())?.isOpen === false ? 'open, although a child case waits for an admin' : null
  }
}

/** What went against the rules, or null. */
export async function walks(on: Stage, steps: Step[], from: Text, hasPicture = false): Promise<string | null> {
  const { world, arjun, circle } = on
  // Every picture is another one, because one that is closed is closed everywhere.
  const picture = () => jpeg({ seen: `garden ${crypto.randomUUID()}` })
  const media = hasPicture
    ? { mediaIds: [await sends(world, arjun.call, picture(), { contentType: 'image/jpeg' })] }
    : {}
  // Nobody has a limit for the day, and nobody remembers what was seen on another walk.
  await world.db.query('delete from guess')
  await world.db.query('delete from safety_look')
  const id = await writes(arjun.call, TEXTS[from], [circle], media)
  const walk = new Walk(on, id, new Rules(from, hasPicture))
  const done = [`${from}${hasPicture ? ' with a picture' : ''}`]
  for (const step of steps) {
    if (!(await walk.takes(step))) continue
    done.push(inWords(step))
    await world.settle()
    await world.tick()
    await world.settle()
    const wrong = await walk.wrong()
    if (wrong) return `${done.join(' > ')}: ${wrong}`
  }
  return null
}

export const ALL_STEPS: Step[] = [
  ...(Object.keys(TEXTS) as Text[]).map((text) => ({ do: 'says', text }) as const),
  ...(['meera', 'appa'] as const).flatMap((who) => [
    ...(['threats', 'intimate', 'child_sexual'] as const).map((as) => ({ do: 'reports', who, as }) as const),
    { do: 'takes back', who } as const,
  ]),
  { do: 'disputes' },
  { do: 'admin', says: 'open' },
  { do: 'admin', says: 'closed' },
  { do: 'admin again', says: 'open' },
  { do: 'admin again', says: 'closed' },
]

/** The same numbers for the same seed, between 0 and 1. */
export function numbersFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
