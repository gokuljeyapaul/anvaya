import { afterEach, expect, it } from 'vitest'
import { daysPass } from '../support/housekeeping'
import { must } from '../support/people'
import { admin, decide, dispute, DOUBTFUL, onlyCase, safeFamily } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { seesIn, writes } from '../support/timelines'

let family: SafeFamily
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const NEVER = { safetyAuditPercent: 0 }
async function shares(...texts: string[]): Promise<void> {
  for (const text of texts) await writes(family.arjun.call, text, [family.circle])
  await family.world.settle()
  family.world.safety.asked = []
}
/** Names are looked at like anything else, but only the posts matter here. */
const NAMES = ['Arjun', 'Meera', 'Raman', 'Raman family']
const lookedAt = () =>
  family.world.safety.asked.map(({ content }) => content.replace(/ \[.*/, '')).filter((one) => !NAMES.includes(one))

it('24.1 every night looks again at what was nearly doubted, at old rules, at people often held, and at a few by chance', async () => {
  family = await safeFamily(NEVER)
  await shares('Quite clear', 'Nearly doubted [[violence:0.19]]')
  await family.world.audit()
  expect(new Set(lookedAt())).toEqual(new Set(['Nearly doubted']))

  family = await safeFamily(NEVER)
  await shares('By the old rules')
  family.world.change({ safetyVersion: 2 })
  await family.world.audit()
  expect(new Set(lookedAt())).toEqual(new Set(['By the old rules']))

  family = await safeFamily(NEVER)
  await writes(family.meera.call, 'From Meera', [family.circle])
  await shares('Quite clear', ...[1, 2, 3].map((one) => `Held ${String(one)} ${DOUBTFUL}`))
  await family.world.audit()
  expect(lookedAt()).toContain('Quite clear')
  expect(lookedAt()).not.toContain('From Meera')

  family = await safeFamily({ safetyAuditPercent: 100 })
  await shares('By chance')
  await family.world.audit()
  expect(new Set(lookedAt())).toEqual(new Set(['By chance']))
}, 30_000)

it('24.2 it has money of its own, goes on where it stopped, and never looks at the same thing again', async () => {
  family = await safeFamily({ safetyAuditPercent: 100, safetyAuditPaise: 2 })
  const { world, meera, appa, circle } = family
  await shares('One', 'Two', 'Three')
  expect(await world.audit()).toMatchObject({ looked: 2, paise: 2 })
  await writes(meera.call, 'The day goes on', [circle])
  await world.settle()
  expect(await seesIn(appa.call, circle)).toContain('The day goes on')

  world.safety.asked = []
  for (let night = 0; night < 10; night += 1) {
    const { paise } = await world.audit()
    expect(paise).toBeLessThanOrEqual(2)
    await daysPass(world, 1)
  }
  expect(await world.audit()).toMatchObject({ looked: 0, paise: 0 })
  const again = world.safety.asked.map(({ content }) => content)
  expect(new Set(again).size).toBe(again.length)
  expect(lookedAt()).toContain('The day goes on')
})

it('24.3 what it finds is closed like anything else, and its author hears it', async () => {
  family = await safeFamily(NEVER)
  await shares('A joke [[judge:hold]]')
  expect(await seesIn(family.meera.call, family.circle)).toHaveLength(1)
  family.world.change({ safetyVersion: 2 })
  const { look } = family.world.safety
  family.world.safety.look = async (part) => {
    const isTheJoke = part.kind === 'words' && part.text.startsWith('A joke')
    return { ...(await look(part)), ...(isTheJoke ? { threats: 0.95 } : {}) }
  }
  expect(await family.world.audit()).toMatchObject({ closed: 1 })
  expect(await seesIn(family.meera.call, family.circle)).toEqual([])
  expect(await seesIn(family.arjun.call, family.circle)).toHaveLength(1)
})

it('24.4 what admins decided is kept only as numbers, for whoever chooses the thresholds', async () => {
  family = await safeFamily(NEVER)
  const { world, arjun, circle } = family
  const { call } = await admin(world)
  for (const decision of ['open', 'closed'] as const) {
    const id = await writes(arjun.call, `The ${decision} quarrel ${DOUBTFUL}`, [circle])
    await world.settle()
    must(await dispute(arjun.call, { kind: 'post', id }))
    must(await decide(call, (await onlyCase(call)).id, decision))
  }
  const audited = await world.audit()
  expect(audited.decisions).toEqual([{ about: 'threats', sure: 5, opened: 1, keptClosed: 1 }])
})
