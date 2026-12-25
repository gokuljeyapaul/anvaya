import { expect, it } from 'vitest'
import { hears, kamalaReads, seeReading, SQUIRREL, takeVoiceBack } from '../support/readings'
import { must } from '../support/people'

it('a tale is read in the voice somebody lent, says that it is a copy, and goes when they take it back', async () => {
  const { world, arjun, kamala, readingId } = await kamalaReads()
  expect(must(await seeReading(arjun, readingId))).toMatchObject({
    status: 'ready',
    madeByAi: true,
    voice: { kind: 'copied', person: { personId: kamala.id, name: 'Kamala' } },
  })
  expect(await hears(world, arjun, readingId)).toBe(`copied(${SQUIRREL})`)

  must(await takeVoiceBack(kamala.call))
  await world.settle()
  expect((await seeReading(arjun, readingId)).ok).toBe(false)
  expect(world.files.stored.size).toBe(0)
  expect(world.problems).toEqual([])
})
