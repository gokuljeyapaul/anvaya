import { expect, it } from 'vitest'
import { daysPass } from '../support/housekeeping'
import { relativeIn } from '../support/circles'
import { must } from '../support/people'
import { mark, NOT_FOUND, picturePost, postOf, report, safeFamily, takeBackReport } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { sharedTwice } from '../support/strangers'
import { seePost, sharePost } from '../support/timelines'

/** SPEC 21.16: how far it reaches that somebody says a picture is sexual with a child. */
const GREETING = 'Good morning with flowers'
/** Fine by the usual mark, and not by the strictest. */
const NOT_CLEARLY = `a child at the beach ${mark('child_sexual', 0.04)}`

/** The same person in another circle too. */
async function memberLike({ world, circle }: SafeFamily, person: string, circleId: string) {
  const { rows } = await world.db.query<{ row: object }>(
    'select to_jsonb(circle_member) as row from circle_member where person_id = $1 and circle_id = $2',
    [person, circle.id],
  )
  return { ...rows[0]?.row, circle_id: circleId }
}

it('one false report closes what was reported, and nobody else’s greeting', async () => {
  const family = await safeFamily()
  const { world, meera, appa } = family
  const { strangers, ours, theirs } = await sharedTwice(family, GREETING)
  must(await report(meera.call, postOf(ours), 'child_sexual'))
  await world.settle()
  expect(await seePost(appa.call, ours)).toEqual(NOT_FOUND)
  must(await seePost(strangers.ravi.call, theirs))
  const again = await strangers.share(GREETING)
  await world.settle()
  must(await seePost(strangers.ravi.call, again))
  // However many share it, the strict look is paid once.
  expect(world.safety.asked.filter(({ kind }) => kind === 'picture')).toHaveLength(1)
})

it('what isn’t clearly fine then closes at once, wherever it is, and nobody hears why', async () => {
  const family = await safeFamily()
  const { world, meera } = family
  const { strangers, ours, theirs } = await sharedTwice(family, NOT_CLEARLY)
  must(await seePost(strangers.ravi.call, theirs))
  must(await report(meera.call, postOf(ours), 'child_sexual'))
  await world.settle()
  expect(await seePost(strangers.ravi.call, theirs)).toEqual(NOT_FOUND)
  const again = await strangers.share(NOT_CLEARLY)
  await world.settle()
  expect(await seePost(strangers.ravi.call, again)).toEqual(NOT_FOUND)
  for (const id of [theirs, again])
    expect(must(await seePost(strangers.lakshmi.call, id))).toMatchObject({ check: { status: 'held', about: null } })
})

it('without an answer it stays closed, and opens once there is one', async () => {
  const family = await safeFamily()
  const { world, meera } = family
  const { strangers, ours, theirs } = await sharedTwice(family, GREETING)
  world.safety.broken.add('look')
  must(await report(meera.call, postOf(ours), 'child_sexual'))
  await world.settle()
  expect(await seePost(strangers.ravi.call, theirs)).toEqual(NOT_FOUND)
  world.safety.broken.clear()
  await daysPass(world, 1)
  await world.tick()
  must(await seePost(strangers.ravi.call, theirs))
})

it('two who saw it in different places close it for good, also when what was seen before is cleaned up', async () => {
  const family = await safeFamily()
  const { world, meera } = family
  const { strangers, ours, theirs } = await sharedTwice(family, GREETING)
  const { postId: another } = await picturePost(family, GREETING)
  must(await report(meera.call, postOf(ours), 'child_sexual'))
  must(await report(strangers.ravi.call, postOf(theirs), 'child_sexual'))
  await world.settle()
  expect(await seePost(meera.call, another)).toEqual(NOT_FOUND)
  await daysPass(world, 91)
  await world.cleanUp()
  const again = await strangers.share(GREETING)
  await world.settle()
  expect(await seePost(strangers.ravi.call, again)).toEqual(NOT_FOUND)
})

it('one person who reports it in two places is still one', async () => {
  const family = await safeFamily()
  const { world, meera } = family
  const { strangers, ours, theirs } = await sharedTwice(family, GREETING)
  const { postId: another } = await picturePost(family, GREETING)
  for (const id of [ours, another]) must(await report(meera.call, postOf(id), 'child_sexual'))
  await world.settle()
  must(await seePost(strangers.ravi.call, theirs))
})

it('what a look finds is closed wherever else it was open already, and stays so', async () => {
  const family = await safeFamily()
  const { world } = family
  const { strangers, theirs } = await sharedTwice(family, GREETING)
  await daysPass(world, 91)
  await world.cleanUp()
  const { look } = world.safety
  world.safety.look = async (part) => ({ ...(await look(part)), child_sexual: part.kind === 'picture' ? 0.9 : 0 })
  await picturePost(family, GREETING)
  await world.settle()
  world.safety.look = look
  await world.tick()
  expect(await seePost(strangers.ravi.call, theirs)).toEqual(NOT_FOUND)
  await daysPass(world, 91)
  await world.cleanUp()
  const again = await strangers.share(GREETING)
  await world.settle()
  expect(await seePost(strangers.ravi.call, again)).toEqual(NOT_FOUND)
})

it('many reports use up nobody’s money for sharing', async () => {
  const family = await safeFamily({ safetyPersonDailyPaise: 60, safetyDailyLimitPaise: 200 })
  const { world, arjun, meera, appa } = family
  for (let i = 0; i < 4; i += 1) {
    const { postId } = await picturePost(family, `the garden ${String(i)}`)
    must(await report(meera.call, postOf(postId), 'child_sexual'))
  }
  await world.settle()
  const { rows } = await world.db.query<{ who: string; paise: number }>(
    'select person_id as who, paise from safety_spending',
  )
  // Four looks at a picture, and four at its words, of which the last three were known.
  expect(rows.find(({ who }) => who === arjun.id)?.paise).toBe(21)
  for (const { id } of [meera, appa]) expect(rows.map(({ who }) => who)).not.toContain(id)
})

it('it doesn’t come from elsewhere to where it was reported', async () => {
  const family = await safeFamily()
  const { world, meera, appa, circle } = family
  const { strangers, ours } = await sharedTwice(family, GREETING)
  // Somebody of the family sings in the choir too.
  const kavya = await relativeIn(world, circle, 'Kavya')
  await world.db.query(
    'insert into circle_member select * from jsonb_populate_record(null::circle_member, $1::jsonb)',
    [JSON.stringify(await memberLike(family, kavya.id, strangers.circle.id))],
  )
  const { postId } = await picturePost({ ...family, arjun: kavya, circle: strangers.circle }, GREETING)
  must(await report(meera.call, postOf(ours), 'child_sexual'))
  await world.settle()
  must(await seePost(strangers.ravi.call, postId))
  must(await sharePost(kavya.call, postId, circle))
  await world.settle()
  expect(await seePost(appa.call, postId)).toEqual(NOT_FOUND)
})

it('a report that is taken back still counts, because somebody may have been pressed', async () => {
  const family = await safeFamily()
  const { world, meera } = family
  const { strangers, ours, theirs } = await sharedTwice(family, GREETING)
  const mine = must(await report(meera.call, postOf(ours), 'child_sexual'))
  must(await takeBackReport(meera.call, mine.id))
  must(await report(strangers.ravi.call, postOf(theirs), 'child_sexual'))
  await world.settle()
  const again = await strangers.share(GREETING)
  await world.settle()
  expect(await seePost(strangers.ravi.call, again)).toEqual(NOT_FOUND)
})
