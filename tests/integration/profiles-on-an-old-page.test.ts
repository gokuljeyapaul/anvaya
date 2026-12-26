import { expect, it, vi } from 'vitest'
import { z } from 'zod'
import { createChild, seeChildren } from '../support/children'
import { startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { allowChild, bothParents, keepChildOut, stepBack, twoCircles } from '../support/parents'
import { must } from '../support/people'
import { NOT_FOUND } from '../support/safety'

vi.setConfig({ testTimeout: 60_000 })

/** As every page had it before a child could have a second parent. An answer that isn't so shows it nothing at all. */
const OldChild = z.object({ id: z.uuid(), circleId: z.uuid(), name: z.string(), ageBand: z.string() })

it('a page from before still reads every profile, wherever it was made', async () => {
  const family = await twoCircles()
  const { meera, arjun, circle, cousins, child } = family
  const wheres = async ({ call }: Someone) =>
    must(await seeChildren(call)).items.map((one) => OldChild.parse(one).circleId)
  const office = must(await startAlone(meera.call, 'Office'))
  const made = must(await createChild(meera.call, office))
  await bothParents({ ...family, child: made }, [cousins])
  expect(await wheres(meera)).toEqual([circle.id, office.id])
  // He isn't where it was made, so it says where he is and the child is too.
  expect(await wheres(arjun)).toEqual([cousins.id])

  // And else nowhere, as if that circle had just been closed.
  must(await keepChildOut(arjun.call, made.id, cousins))
  const nowhere = async (by: Someone) => {
    const [circleId] = (await wheres(by)).toReversed()
    expect([circle.id, cousins.id, office.id]).not.toContain(circleId)
    expect(await by.call('seeCircle', { circleId } as never)).toEqual(NOT_FOUND)
    expect(await allowChild(by.call, made.id, { id: circleId as typeof circle.id })).toEqual(NOT_FOUND)
  }
  await nowhere(arjun)
  must(await stepBack(meera.call, made.id))
  await nowhere(arjun)
  expect(must(await seeChildren(meera.call)).items).toMatchObject([{ id: child.id }])
})
