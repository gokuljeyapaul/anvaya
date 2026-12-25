import type { Circle } from '@anvaya/shared'
import { expect, it } from 'vitest'
import { createChild, letsIn } from '../support/children'
import { leaveCircle, newPerson, relativeIn, removeMember, setRole, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { casesIn, findsAll, posts } from '../support/journey'
import type { Finds, Posted } from '../support/journey'
import { allowAi, draftWorld } from '../support/letter-drafts'
import { must } from '../support/people'
import { deletePost, joins, unsharePost } from '../support/timelines'

const FAMILY = 'the family'
const COUSINS = 'the cousins'
const CIRCLES = [FAMILY, COUSINS]

interface Person {
  who: Someone
  /** The circles they are in now. */
  isIn: string[]
}

/** What the rules say somebody finds, worked out without asking Anvaya. */
function shouldFind(posted: Posted[], isIn: string[], child: string | null, isAuthor: boolean): Finds {
  const finds: Finds = {}
  const only = (isSo: boolean, where: string) => (isSo ? [where] : [])
  for (const { name, circle, isForChild, mediaIds } of posted) {
    const isShared = isIn.includes(circle ?? 'nowhere')
    if (!isAuthor && !isShared) continue
    const called = isForChild ? child : null
    const says = called === null ? '' : `, for ${called}${isAuthor ? ' (and who that is)' : ''}`
    finds[name] = [
      `own timeline${says}`,
      ...only(isShared, `timeline of ${String(circle)}${says}`),
      ...only(isAuthor, 'own posts'),
      ...only(isAuthor && called !== null, 'posts for the child'),
      `by itself${says}`,
      ...mediaIds.map(() => 'its file'),
    ]
  }
  return finds
}

it('13.10 Whatever is posted, for oneself or for a child, is found by exactly those it was shared with, file and all, and by nobody else once it is taken back or they have left.', async () => {
  const world = await draftWorld()
  const arjun = await newPerson(world, 'Arjun')
  const circles: Record<string, Circle> = {}
  for (const name of CIRCLES) circles[name] = must(await startAlone(arjun.call, name))
  const [family, cousins] = CIRCLES.map((name) => circles[name]) as [Circle, Circle]
  const meera = await relativeIn(world, family, 'Meera')
  await joins(world, cousins, meera)
  must(await setRole(arjun.call, family, meera.id, 'core'))
  const [kavya, suresh] = [await relativeIn(world, family, 'Kavya'), await relativeIn(world, cousins, 'Suresh')]
  const lakshmi = await relativeIn(world, family, 'Lakshmi')
  must(await leaveCircle(lakshmi.call, family))
  const people: Record<string, Person> = {
    Meera: { who: meera, isIn: CIRCLES },
    Arjun: { who: arjun, isIn: CIRCLES },
    'Kavya, of the family': { who: kavya, isIn: [FAMILY] },
    'Suresh, of the cousins': { who: suresh, isIn: [COUSINS] },
    'Lakshmi, who has left': { who: lakshmi, isIn: [] },
    'a stranger': { who: await newPerson(world, 'Diya'), isIn: [] },
    'somebody signed out': { who: { call: world.browser(), id: meera.id }, isIn: [] },
  }
  const { id: childId } = must(await createChild(meera.call, family))
  await letsIn(meera.call, childId, cousins)
  let child: string | null = 'Kuttima'
  await allowAi(meera.call)
  const everPosted: Posted[] = []
  for (const one of casesIn(CIRCLES)) everPosted.push(await posts(world, meera, one, { circles, childId }))
  expect(everPosted).toHaveLength(7 * 2 * 3)
  let posted = everPosted

  const OUTSIDERS = Object.keys(people).slice(4)
  /** Those who are in neither circle look at the start and at the end only. It takes long enough. */
  const everybodyFinds = async (when: string, withOutsiders = false) => {
    for (const [name, { who, isIn }] of Object.entries(people)) {
      if (OUTSIDERS.includes(name) && !withOutsiders) continue
      const finds = await findsAll(world, who.call, { posted: everPosted, circles, childId })
      expect(finds, `${name}, ${when}`).toEqual(shouldFind(posted, isIn, child, who.call === meera.call))
    }
  }
  await everybodyFinds('at first', true)

  const unshared = new Set(posted.filter(({ circle }, at) => circle !== null && at % 4 < 2))
  for (const { id, circle } of unshared) must(await unsharePost(meera.call, id, circles[circle ?? ''] ?? family))
  posted = posted.map((one) => (unshared.has(one) ? { ...one, circle: null } : one))
  const deleted = new Set(posted.filter((_one, at) => at % 5 === 0))
  for (const { id } of deleted) must(await deletePost(meera.call, id))
  await world.settle()
  posted = posted.filter((one) => !deleted.has(one))
  await everybodyFinds('after some were taken back and some deleted')

  must(await leaveCircle(kavya.call, family))
  people['Kavya, of the family'] = { who: kavya, isIn: [] }
  must(await removeMember(arjun.call, cousins, suresh.id))
  people['Suresh, of the cousins'] = { who: suresh, isIn: [] }
  await everybodyFinds('after Kavya left and Suresh was taken out')

  // What she shared stays, and the child's profile goes with her place in the family.
  must(await leaveCircle(meera.call, family))
  people.Meera = { who: meera, isIn: [COUSINS] }
  child = null
  await everybodyFinds('after Meera left the family', true)
  expect(world.problems).toEqual([])
}, 120_000)
