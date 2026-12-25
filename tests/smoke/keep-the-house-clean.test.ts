import { expect, it } from 'vitest'
import { PASSWORD, newPerson, relativeIn } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { daysPass } from '../support/housekeeping'
import { jpeg } from '../support/made/jpeg'
import { uploads } from '../support/media'
import { arjunStartsACircle, must } from '../support/people'
import { sees, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import { atHome } from '../support/home'

it('what nobody needs goes at night, and what a family closes goes at once', async () => {
  const world = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(world)
  const meera = await relativeIn(world, circle, 'Meera')
  await writes(meera.call, 'From Meera', [circle])
  await writes(arjun, 'From Arjun', [circle])
  await uploads(world, arjun, jpeg(), { contentType: 'image/jpeg' })
  await daysPass(world, 2)
  await world.cleanUp()
  expect(world.files.stored.size).toBe(0)
  expect(await sees(arjun)).toEqual(['From Arjun', 'From Meera'])

  must(await closeAccount(meera.call, { password: PASSWORD }))
  expect(await sees(arjun)).toEqual(['From Arjun'])
  must(await closeCircle(arjun, circle, circle.name))
  expect(must(await atHome(arjun)).circles).toEqual([])
  expect(await sees((await newPerson(world, 'Kavya')).call)).toEqual([])
  expect(world.problems).toEqual([])
})
