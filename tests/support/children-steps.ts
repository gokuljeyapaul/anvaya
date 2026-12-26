import type { Circle } from '@anvaya/shared'
import { leaveCircle, setRole } from './circles'
import type { Someone } from './circles'
import { asks } from './gatherings'
import { createMemory, put } from './memories'
import { allowChild, askParent, becomeParent, keepChildOut, keepOutChildren, stepBack, twoCircles } from './parents'
import type { TwoCircles } from './parents'
import { must } from './people'
import { dispute, onlyCase, openAgain, postOf, report, shutDown, twoAdmins, WAR } from './safety'
import { childs, setMyTag } from './tags'
import { createPost, joins, writes } from './timelines'

import { PARENTS, PLACES } from './children-rules'
import type { Rules, Where } from './children-rules'

export type Step = [name: string, go: () => Promise<boolean>]

/** With a circle that two admins can close and open again. */
export interface Walked extends TwoCircles {
  first: Someone
  second: Someone
  caseId: string
}
export async function walked(): Promise<Walked> {
  const on = await twoCircles()
  const { first, second } = await twoAdmins(on.world)
  const war = await writes(on.arjun.call, WAR, [on.cousins])
  await on.world.settle()
  must(await dispute(on.arjun.call, postOf(war)))
  return { ...on, first, second, caseId: (await onlyCase(first.call)).id }
}

export function stepsOf(on: Walked, rules: Rules, count: { of: number }): Step[] {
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
            rules.change(() => {
              rules.saysYes(one, where)
            })
            return true
          },
        ],
        [
          `${one} keeps out of ${where}`,
          async () => {
            if (!(await keepChildOut(call, child.id, homeOf(where))).ok) return false
            rules.change(() => {
              rules.saysNo(one, where)
            })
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
    steps.push([
      `${one} tells in cousins whose parent they are`,
      async () => (await setMyTag(call, on.cousins, childs(child.id, 'dad'))).ok,
    ])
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
        `${one} says yes while cousins is closed`,
        async () => {
          if (rules.parents.has(one)) return false
          await askParent(on[other].call, child.id, on[one])
          const wasAllowed = rules.isAllowed('cousins')
          must(await shutDown(on.first.call, on.caseId, 'circle', 'now'))
          const agreed = await becomeParent(call, child.id, rules.isAllowed('circle') ? [on.circle] : [])
          must(await openAgain(on.second.call, on.caseId, 'circle'))
          if (!agreed.ok) return false
          rules.change(() => {
            if (rules.isAllowed('circle')) rules.saysYes(one, 'circle')
            if (wasAllowed) rules.unsaid.add(`${one} cousins`)
            rules.parents.add(one)
          })
          return true
        },
      ],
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
