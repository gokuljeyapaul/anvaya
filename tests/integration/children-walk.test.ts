import type { Circle } from '@anvaya/shared'
import { expect, it, vi } from 'vitest'
import { leaveCircle, setRole } from '../support/circles'
import type { Someone } from '../support/circles'
import { asks } from '../support/gatherings'
import { createMemory, put } from '../support/memories'
import {
  allowChild,
  askParent,
  becomeParent,
  childrenIn,
  keepChildOut,
  keepOutChildren,
  stepBack,
  twoCircles,
} from '../support/parents'
import type { TwoCircles } from '../support/parents'
import { must } from '../support/people'
import { found, postOf, report } from '../support/safety'
import { numbersFrom } from '../support/numbers'
import { childs, setMyTag } from '../support/tags'
import { createPost, joins, seePost } from '../support/timelines'

vi.setConfig({ testTimeout: 580_000, hookTimeout: 60_000 })

/** Another `WALK_SEED` walks elsewhere, and `WALKS` says how often. */
const SEED = Number(process.env.WALK_SEED ?? 1)
const WALKS = Number(process.env.WALKS ?? 12)

type Parent = 'meera' | 'arjun'
type Where = 'circle' | 'cousins'
const PARENTS = ['meera', 'arjun'] as const
const PLACES = ['circle', 'cousins'] as const
interface Made {
  id: string
  by: Parent
  isForChild: boolean
  in: Set<Where>
}

/** SPEC 17 and 30.8 to 30.13, as simple as they can be said. */
class Rules {
  parents = new Set<Parent>(['meera'])
  yes = new Set<string>()
  posts: Made[] = []
  inside = new Set(['meera circle', 'meera cousins', 'arjun circle', 'arjun cousins'])
  /** Whoever runs the family's circle. */
  core = new Set<Parent>(PARENTS)
  maker: Parent = 'meera'
  home: Where | null = 'circle'
  isGone = false

  isAllowed = (where: Where) =>
    !this.isGone && this.parents.size > 0 && [...this.parents].every((one) => this.yes.has(`${one} ${where}`))
  isHere = (where: Where) =>
    this.isAllowed(where) && [...this.parents].some((one) => this.inside.has(`${one} ${where}`))
  /** Whatever ends its being allowed anywhere takes all that was made for the child from there. */
  change(what: () => void): void {
    const before = PLACES.filter(this.isAllowed)
    what()
    for (const where of PLACES) {
      if (![...this.parents].some((one) => this.inside.has(`${one} ${where}`)))
        PARENTS.forEach((one) => this.yes.delete(`${one} ${where}`))
      if (before.includes(where) && !this.isAllowed(where))
        this.posts.filter((post) => post.isForChild).forEach((post) => post.in.delete(where))
    }
  }
  stepsBack(one: Parent): void {
    for (const post of this.posts) if (post.by === one) post.isForChild = false
    this.parents.delete(one)
    for (const where of PLACES) this.yes.delete(`${one} ${where}`)
    this.maker = [...this.parents][0] ?? one
    if (this.home && !this.inside.has(`${this.maker} ${this.home}`)) this.home = null
  }
  /** Out of the circle where the profile was made, or no core member there any more. */
  losesHome(one: Parent, where: Where): void {
    if (one !== this.maker || where !== this.home || this.isGone) return
    if (this.parents.size > 1) this.stepsBack(one)
    else {
      this.isGone = true
      for (const post of this.posts) post.isForChild = false
    }
  }
}

type Step = [name: string, go: () => Promise<boolean>]

function stepsOf(on: TwoCircles, rules: Rules, count: { of: number }): Step[] {
  const { world, child, appa, suresh } = on
  const homeOf = (where: Where): Circle => on[where]
  const readerIn = (where: Where): Someone => (where === 'circle' ? appa : suresh)
  const steps: Step[] = []
  for (const one of PARENTS) {
    const { call } = on[one]
    for (const where of PLACES) {
      const key = `${one} ${where}`
      steps.push(
        [
          `${one} allows ${where}`,
          async () => {
            if (!(await allowChild(call, child.id, homeOf(where))).ok) return false
            rules.yes.add(key)
            return true
          },
        ],
        [
          `${one} keeps out of ${where}`,
          async () => {
            if (!(await keepChildOut(call, child.id, homeOf(where))).ok) return false
            rules.change(() => rules.yes.delete(key))
            return true
          },
        ],
        [
          `${one} posts in ${where}`,
          async () => {
            const made = await createPost(call, {
              text: `Post ${String((count.of += 1))}`,
              mediaIds: [],
              happened: null,
              circleIds: [homeOf(where).id],
              forChildId: child.id,
            })
            if (!made.ok) return false
            rules.posts.push({ id: made.data.id, by: one, isForChild: true, in: new Set([where]) })
            await createMemory(call, {
              title: 'Kept',
              text: null,
              happened: null,
              things: [put('post', made.data.id)],
              circleIds: [homeOf(where === 'circle' ? 'cousins' : 'circle').id],
            })
            return true
          },
        ],
        [
          `${one} writes and asks in ${where}`,
          async () => {
            const to = readerIn(where)
            const letter = await call('sendLetter', {
              circleId: homeOf(where).id,
              to: { personId: to.id },
              text: 'A drawing',
              mediaIds: [],
              sendAs: 'now',
              forChildId: child.id,
            } as never)
            await asks(call, homeOf(where), to, 'What did you play?', { forChildId: child.id })
            return letter.ok
          },
        ],
        [
          `${one} leaves ${where}`,
          async () => {
            if (!(await leaveCircle(call, homeOf(where))).ok) return false
            rules.change(() => {
              rules.inside.delete(key)
              for (const post of rules.posts) if (post.by === one) post.in.delete(where)
              if (where === 'circle') rules.core.delete(one)
              rules.losesHome(one, where)
              rules.yes.delete(key)
            })
            return true
          },
        ],
        [
          `${one} is back in ${where}`,
          async () => {
            if (rules.inside.has(key)) return false
            await joins(world, homeOf(where), on[one])
            rules.inside.add(key)
            if (where === 'circle') rules.core.add(one)
            return true
          },
        ],
      )
    }
    const other = one === 'meera' ? 'arjun' : 'meera'
    steps.push(
      [
        `${one} steps back`,
        async () => {
          if (!(await stepBack(call, child.id)).ok) return false
          rules.change(() => {
            if (rules.parents.has(one)) rules.stepsBack(one)
          })
          return true
        },
      ],
      ...[PLACES, ['circle'] as const, [] as const].map((some): Step => [
        `${one} says yes with ${some.join('+') || 'none'}`,
        async () => {
          if (rules.parents.has(one)) return false
          await askParent(on[other].call, child.id, on[one])
          const wanted = some.filter(rules.isAllowed)
          if (!(await becomeParent(call, child.id, wanted.map(homeOf))).ok) return false
          rules.change(() => {
            rules.parents.add(one)
            for (const where of wanted) rules.yes.add(`${one} ${where}`)
          })
          return true
        },
      ]),
      [
        `${other} makes ${one} a member`,
        async () => {
          if (!(await setRole(on[other].call, on.circle, on[one].id, 'member')).ok) return false
          rules.change(() => {
            if (rules.core.delete(one)) rules.losesHome(one, 'circle')
          })
          return true
        },
      ],
    )
  }
  for (const where of PLACES) {
    steps.push(
      [
        `${where} is without children, and with them again`,
        async () => {
          if (!(await keepOutChildren(on.meera.call, homeOf(where))).ok) return false
          must(await keepOutChildren(on.meera.call, homeOf(where), false))
          rules.change(() => {
            for (const one of PARENTS) rules.yes.delete(`${one} ${where}`)
          })
          return true
        },
      ],
      [
        `the reader in ${where} says whose they are`,
        async () => (await setMyTag(readerIn(where).call, homeOf(where), childs(child.id, 'grandfather'))).ok,
      ],
      [
        `the reader in ${where} reports a post`,
        async () => {
          const post = rules.posts.find((made) => made.in.has(where))
          if (!post || !(await report(readerIn(where).call, postOf(post.id), 'child_sexual')).ok) return false
          // Closed for everybody, and hidden from whoever said so. Nothing here opens it again.
          rules.posts = rules.posts.filter((made) => made !== post)
          return true
        },
      ],
    )
  }
  return steps
}

/** Without the child being there, nothing that somebody finds says that there is one. */
async function isNamed(where: Where, on: TwoCircles): Promise<boolean> {
  const all = await found((where === 'circle' ? on.appa : on.suresh).call, on[where])
  return [on.child.id, 'Bujji'].some((what) => all.includes(what))
}

async function wrongPost(where: Where, { call }: Someone, rules: Rules): Promise<string | null> {
  for (const post of rules.posts) {
    const isSeen = (await seePost(call, post.id)).ok
    // What somebody posted goes with them, too.
    const isMeant = post.in.has(where) && rules.inside.has(`${post.by} ${where}`)
    if (isSeen !== isMeant) return `${where}: a post ${isSeen ? 'is still there' : 'has gone'}`
  }
  return null
}

/** What went against the rules in one place, or null. */
async function wrongIn(where: Where, on: TwoCircles, rules: Rules): Promise<string | null> {
  const reader = where === 'circle' ? on.appa : on.suresh
  const isListed = must(await childrenIn(reader.call, on[where])).items.length > 0
  if (isListed !== rules.isHere(where)) return `${where}: the child is ${isListed ? '' : 'not '}listed`
  if (!isListed && (await isNamed(where, on))) return `${where}: named, although not allowed`
  return wrongPost(where, reader, rules)
}
const wrong = async (on: TwoCircles, rules: Rules) =>
  (await wrongIn('circle', on, rules)) ?? (await wrongIn('cousins', on, rules))

it('whatever parents do one after another, a child is where every parent says yes, and nothing for them is anywhere else', async () => {
  const next = numbersFrom(SEED)
  const bad: string[] = []
  const count = { of: 0 }
  for (let walk = 0; walk < WALKS; walk += 1) {
    const on = await twoCircles()
    const rules = new Rules()
    const steps = stepsOf(on, rules, count)
    const done: string[] = []
    while (done.length < 30 && !rules.isGone) {
      const step = steps[Math.floor(next() * steps.length)]
      await on.world.db.query('delete from guess')
      if (!step || !(await step[1]())) continue
      done.push(step[0])
      await on.world.settle()
      const why = await wrong(on, rules)
      if (why) {
        bad.push(`${done.join(' > ')}: ${why}`)
        break
      }
    }
    bad.push(...on.world.problems.map((one) => `${done.join(' > ')}: ${String(one)}`))
  }
  expect(bad).toEqual([])
})
