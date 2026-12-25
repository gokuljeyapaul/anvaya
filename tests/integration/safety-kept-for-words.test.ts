import { expect, it, vi } from 'vitest'
import { daysPass } from '../support/housekeeping'
import { must } from '../support/people'
import { NOT_FOUND, picturePost, safeFamily } from '../support/safety'
import { seePost, writes } from '../support/timelines'

it('an ordinary message still opens when others have shared pictures all day, and the next picture waits', async () => {
  const family = await safeFamily()
  const { world, arjun, meera, appa, circle } = family
  await world.settle()
  // All that pictures, films and voices may use of everybody's 2500.
  await world.db.exec(`delete from safety_spending;
    insert into safety_spending values ((now() at time zone 'Asia/Kolkata')::date, '00000000-0000-0000-0000-000000000000', 1998)`)
  const { postId } = await picturePost(family, 'the garden')
  const id = await writes(meera.call, 'Good night', [circle])
  await world.settle()
  must(await seePost(appa.call, id))
  expect(await seePost(appa.call, postId)).toEqual(NOT_FOUND)
  must(await seePost(arjun.call, postId))

  await daysPass(world, 1)
  await world.db.exec('delete from safety_spending')
  await world.tick()
  must(await seePost(appa.call, postId))
})

it('a look that takes long holds up no other', async () => {
  const { world, arjun, appa, circle } = await safeFamily({ safetyWaitMs: 20 })
  await world.settle()
  world.safety.broken.add('look')
  const [slow, other] = [await writes(arjun.call, 'Slow', [circle]), await writes(arjun.call, 'Quick', [circle])]
  await world.settle()
  world.safety.broken.clear()
  await daysPass(world, 1)
  let letGo = (): void => undefined
  const isReady = new Promise<void>((resolve) => (letGo = resolve))
  const look = world.safety.look.bind(world.safety)
  world.safety.look = async (part) => {
    if (part.kind === 'words' && part.text === 'Slow') await isReady
    return look(part)
  }
  const ticking = world.tick()
  await vi.waitFor(async () => {
    must(await seePost(appa.call, other))
  })
  expect(await seePost(appa.call, slow)).toEqual(NOT_FOUND)
  letGo()
  await ticking
  must(await seePost(appa.call, slow))
})
