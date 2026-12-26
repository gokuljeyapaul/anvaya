import { expect, it, vi } from 'vitest'
import type { Someone } from '../support/circles'
import { PLACES, Rules } from '../support/children-rules'
import type { Where } from '../support/children-rules'
import { stepsOf, walked } from '../support/children-steps'
import { numbersFrom } from '../support/numbers'
import { childrenIn } from '../support/parents'
import type { TwoCircles } from '../support/parents'
import { must } from '../support/people'
import { found } from '../support/safety'
import { seePost } from '../support/timelines'

vi.setConfig({ testTimeout: 580_000, hookTimeout: 60_000 })

/** Another `WALK_SEED` walks elsewhere, and `WALKS` says how often. */
const SEED = Number(process.env.WALK_SEED ?? 1)
const WALKS = Number(process.env.WALKS ?? 12)

/** Without the child being there, nothing that somebody finds says that there is one. */
async function isNamed(where: Where, on: TwoCircles): Promise<boolean> {
  const all = await found((where === 'circle' ? on.appa : on.suresh).call, on[where])
  return [on.child.id, 'Bujji'].some((what) => all.includes(what))
}

async function wrongPost(where: Where, { call }: Someone, rules: Rules): Promise<string | null> {
  for (const post of rules.posts) {
    const isSeen = (await seePost(call, post.id)).ok
    // What somebody posted goes with them, too.
    const isMeant =
      post.in.has(where) && !(post.isForChild && rules.isPending(where)) && rules.inside.has(`${post.by} ${where}`)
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
    const on = await walked()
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
