import type { SafetyCategory } from '@anvaya/shared'
import { relativeIn } from './circles'
import type { Someone } from './circles'
import { jpeg } from './made/jpeg'
import { sends } from './media'
import { must } from './people'
import { CHILD, decide, dispute, postOf, report, safeFamily, seeCase, takeBackReport, twoAdmins } from './safety'
import type { SafeFamily } from './safety'
import { changePost, seePost, writes } from './timelines'

/** What a post can say, and what the looks make of it. Only planted marks, nothing real. */
export const TEXTS = {
  plain: 'The mangoes came',
  other: 'It rained all day',
  /** Fine, until somebody reports it as intimate. Then the look isn't sure enough. */
  hidden: 'What the aunt told [[intimate:0.1]]',
  /** The first look isn't sure, so it stays closed. */
  doubted: 'Appa in the war [[violence:0.5]]',
  /** A look suspects a child. */
  suspected: `At the river ${CHILD}`,
} as const
export type Text = keyof typeof TEXTS
type Who = 'meera' | 'appa'

export type Step =
  | { do: 'says'; text: Text }
  | { do: 'reports'; who: Who; as: SafetyCategory }
  | { do: 'takes back'; who: Who }
  | { do: 'disputes' }
  | { do: 'admin'; says: 'open' | 'closed' }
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

interface Said {
  as: SafetyCategory
  text: Text
  isAnswered: boolean
  /** It may still count. */
  isPerhaps?: boolean
}
const RANK: SafetyCategory[] = ['intimate', 'child_sexual']
const rank = (as: SafetyCategory) => RANK.indexOf(as)

/** The rules of SPEC 21 and 22, as simple as they can be said. */
class Rules {
  now: Text = 'plain'
  /** What the case is about: while only an admin can open it, nobody looks at what its author makes of it. */
  private looked: Text = 'plain'
  readonly said = new Map<Who, Said>()
  private readonly disputed = new Map<Text, 'look' | 'reports'>()
  private readonly decided = new Map<Text, 'open' | 'closed'>()
  private readonly saidChild = new Set<string>()
  /** Somebody said that it is about a child, so no look comes to anything until an admin says that it isn't. */
  private isForAdmins = false
  /** An admin said no to a child case that it was in, so it is closed wherever it is. */
  private isPictureClosed = false
  /** What waits for an admin because of a child. The last of them is asked about, and that answer is for all. */
  private readonly children = new Set<Text>()
  /** Whatever ever was one. */
  private readonly childCases = new Set<Text>()

  constructor(
    text: Text,
    private readonly hasPicture: boolean,
  ) {
    this.says(text)
  }

  private against(): Said[] {
    return [...this.said.values()].filter(
      ({ as, text, isAnswered }) => !isAnswered && (text === this.now || (this.hasPicture && rank(as) >= 0)),
    )
  }
  private byReports(): string | null {
    const against = this.against()
    if (against.length > 1) return 'two people reported it'
    const isIntimate = against.some(({ as }) => as === 'intimate')
    if (isIntimate && this.hasPicture) return 'its picture was reported as intimate'
    return isIntimate && this.now === 'hidden' ? 'the look finds a little of what was reported' : null
  }

  /** Why nobody else may see it. */
  mustStayClosed(): string | null {
    if (this.children.size > 0) return 'an admin has to answer whether it is about a child'
    if (this.isForAdmins) return 'an admin agreed that it is about a child'
    if (this.isPictureClosed) return 'an admin closed its picture'
    const decided = this.decided.get(this.now)
    if (decided) return decided === 'closed' ? 'an admin closed it' : null
    if (this.now === 'doubted') return 'the look holds it'
    if (this.disputed.get(this.now) === 'look') return 'an admin has to answer its author'
    return this.byReports()
  }
  /** Why it may be closed, although it needn't. */
  mayStayClosed(): string | null {
    const must = this.mustStayClosed()
    if (must || this.decided.get(this.now) === 'open') return must
    if (this.disputed.has(this.now)) return 'an admin has yet to answer its author'
    if ([...this.said.values()].some(({ isPerhaps }) => isPerhaps)) return 'its picture was reported'
    return null
  }

  /** What an admin decides about next. */
  isAskedAbout = (): Text => [...this.children].at(-1) ?? this.looked

  reports(who: Who, as: SafetyCategory): void {
    const before = this.said.get(who)
    if (before && rank(as) <= rank(before.as)) return
    this.said.set(who, { as, text: this.now, isAnswered: false })
    const key = `${who} ${this.now}`
    const isOpened = this.decided.get(this.now) === 'open'
    const isNewOfAChild = as === 'child_sexual' && !(isOpened && this.saidChild.has(key))
    if (isNewOfAChild) this.isOfAChild(key)
    else if (isOpened) this.said.set(who, { as, text: this.now, isAnswered: true })
  }
  private isOfAChild(key: string): void {
    this.isForAdmins = true
    this.waits()
    this.saidChild.add(key)
  }
  private waits(): void {
    this.children.delete(this.now)
    this.children.add(this.now)
    this.childCases.add(this.now)
    this.decided.delete(this.now)
  }
  says(text: Text): void {
    this.now = text
    this.isLookedAt()
  }
  private isLookedAt(): void {
    if (this.isForAdmins) return
    this.looked = this.now
    if (this.now === 'suspected' && !this.decided.has(this.now)) this.waits()
  }
  disputes(): void {
    if (!this.disputed.has(this.looked)) this.disputed.set(this.looked, this.isOfTheLook() ? 'look' : 'reports')
    // Then it waits for an admin once more.
    if (this.childCases.has(this.looked)) this.children.add(this.looked)
  }
  private readonly isOfTheLook = () => this.looked === 'doubted'
  admin(says: 'open' | 'closed', about: Text): void {
    const older = this.children.has(about) ? [...this.children].filter((text) => text !== about) : []
    for (const text of older) this.decided.set(text, 'closed')
    this.children.clear()
    const wasOpen = this.decided.get(about) === 'open'
    this.decided.set(about, says)
    if (this.childCases.has(about)) this.isPictureClosed = this.hasPicture && says === 'closed'
    if (says === 'closed') this.saysNo(about, wasOpen)
    else this.saysYes([about, ...older])
  }
  private saysNo(about: Text, wasOpen: boolean): void {
    this.isForAdmins ||= wasOpen && this.childCases.has(about)
    for (const said of this.said.values()) if (said.text === about) said.isAnswered = false
  }
  private saysYes(to: Text[]): void {
    for (const said of this.said.values()) {
      const isOfThePicture = this.hasPicture && rank(said.as) >= 0
      // The admin saw the picture, but wasn't asked about what was said of it beside other words.
      if (!said.isAnswered && isOfThePicture && !to.includes(said.text)) said.isPerhaps = true
      said.isAnswered ||= to.includes(said.text) || isOfThePicture
    }
    this.isForAdmins = false
    this.isLookedAt()
  }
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
    return step.do === 'disputes' ? this.disputes() : this.admin(step.says)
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
    must(await dispute(this.on.arjun.call, postOf(this.id)))
    this.rules.disputes()
    return true
  }
  private async admin(says: 'open' | 'closed') {
    const { call } = this.on.lakshmi
    const about = this.rules.isAskedAbout()
    const found = await this.caseNow()
    if (!found || !(await seeCase(call, found.id)).ok || !(await decide(call, found.id, says)).ok) return false
    this.rules.admin(says, about)
    return true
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
