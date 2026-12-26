import type { SafetyCategory } from '@anvaya/shared'
import { CHILD } from './safety'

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
export type Who = 'meera' | 'appa'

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
export class Rules {
  now: Text = 'plain'
  /** What the case is about: while only an admin can open it, nobody looks at what its author makes of it. */
  private looked: Text = 'plain'
  readonly said = new Map<Who, Said>()
  private readonly disputed = new Map<Text, 'look' | 'reports'>()
  private readonly decided = new Map<Text, 'open' | 'closed'>()
  private readonly saidChild = new Set<string>()
  /** Somebody said that it is about a child, so no look comes to anything until an admin says that it isn't. */
  private isForAdmins = false
  /** What an admin said no to about a child, and when. */
  private readonly noes = new Map<Text, number>()
  /** When each child case was asked about. */
  private readonly asked = new Map<Text, number>()
  private clock = 0
  /** How often its author disputed what, and which of it waits for an answer. */
  private readonly timesDisputed = new Map<Text, number>()
  private readonly isAnswerDue = new Set<Text>()
  /** An admin said no to a child case that it was in, so it is closed wherever it is. */
  private isPictureClosed = false
  /** What its author disputed while something else kept it closed too. */
  private isWaitedFor: Text | null = null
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
    if (this.isForAdmins || this.noes.size > 0) return 'an admin agreed that it is about a child'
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
    if (must) return must
    if (this.isWaitedFor === this.now) return 'its author waits for an answer'
    if (this.decided.get(this.now) === 'open') return null
    if (this.disputed.has(this.now)) return 'an admin has yet to answer its author'
    if ([...this.said.values()].some(({ isPerhaps }) => isPerhaps)) return 'its picture was reported'
    return null
  }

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
    this.asks(this.now)
    this.childCases.add(this.now)
    this.decided.delete(this.now)
  }
  private asks(about: Text): void {
    if ([...this.children].at(-1) === about) return
    this.children.delete(about)
    this.children.add(about)
    this.asked.set(about, (this.clock += 1))
  }
  private readonly askedAt = (text: Text) => this.asked.get(text) ?? 0
  says(text: Text): void {
    this.now = text
    this.isLookedAt()
  }
  private isLookedAt(): void {
    if (this.isForAdmins) return
    this.looked = this.now
    if (this.now === 'suspected' && !this.decided.has(this.now)) this.waits()
  }
  /** While a no stands: twice for the same words, and not while they wait for an answer. */
  mustHearDispute = (): boolean =>
    this.noes.size > 0 && (this.timesDisputed.get(this.now) ?? 0) < 2 && !this.isAnswerDue.has(this.now)
  disputes(): void {
    const about = this.noes.size > 0 ? this.now : this.looked
    this.timesDisputed.set(about, (this.timesDisputed.get(about) ?? 0) + 1)
    this.isAnswerDue.add(about)
    // An admin is asked about today's words, because only that can end the no.
    if (this.noes.size > 0) {
      this.looked = this.now
      this.children.delete(this.now)
      this.waits()
      return
    }
    this.isWaitedFor = this.looked
    if (!this.disputed.has(this.looked)) this.disputed.set(this.looked, this.isOfTheLook() ? 'look' : 'reports')
    // Then it waits for an admin once more.
    const isOver = this.childCases.has(this.looked) && !this.children.has(this.looked)
    if (isOver && this.decided.get(this.looked) !== 'open') this.asks(this.looked)
  }
  private readonly isOfTheLook = () => this.looked === 'doubted'
  admin(says: 'open' | 'closed', about: Text): void {
    const isOfAChild = this.childCases.has(about)
    const older = [...this.children].filter((text) => isOfAChild && this.askedAt(text) < this.askedAt(about))
    for (const text of older) this.decided.set(text, 'closed')
    for (const text of [about, ...older]) {
      this.children.delete(text)
      this.isAnswerDue.delete(text)
    }
    if (this.isWaitedFor === about) this.isWaitedFor = null
    this.decided.set(about, says)
    if (isOfAChild) this.isAnsweredOfAChild(says, about)
    if (says === 'closed') this.saysNo(about)
    else this.saysYes([about, ...older])
  }
  /** A yes ends that no, and each that was given before this was asked about. */
  private isAnsweredOfAChild(says: 'open' | 'closed', about: Text): void {
    if (says === 'closed') this.noes.set(about, (this.clock += 1))
    else for (const [text, at] of this.noes) if (text === about || at < this.askedAt(about)) this.noes.delete(text)
    this.isPictureClosed = this.hasPicture && this.noes.size > 0
    this.isForAdmins = this.noes.size > 0
  }
  private saysNo(about: Text): void {
    for (const said of this.said.values()) if (said.text === about) said.isAnswered = false
  }
  private saysYes(to: Text[]): void {
    for (const said of this.said.values()) {
      const isOfThePicture = this.hasPicture && rank(said.as) >= 0
      // The admin saw the picture, but wasn't asked about what was said of it beside other words.
      if (!said.isAnswered && isOfThePicture && !to.includes(said.text)) said.isPerhaps = true
      said.isAnswered ||= to.includes(said.text) || isOfThePicture
    }
    this.isForAdmins &&= this.noes.size > 0
    this.isLookedAt()
  }
}
