import { expect } from 'vitest'
import { appaTells, invites, lastIn, posts, theRamans } from './support/doings'
import { journey } from './support/journey'
import type { Person } from './support/person'

journey(
  'Meera puts her circles in order, and sees where something has come',
  { rules: ['11.14', '11.15'] },
  async (all) => {
    const { say } = all
    const family = await theRamans(all)
    const { arjun, meera, nila, circle } = family
    const cousins = await meera.does('startCircle', { name: 'Cousins' })
    const pinsOf = async (person: Person) =>
      (await person.does('seeCircles')).items.map(({ name, pinned }) => [name, pinned])
    const atHome = async (person: Person, id = circle.id) =>
      (await person.does('seeCircles')).items.find((one) => one.id === id)

    say('She pins her cousins first and the family second. Arjun is told nothing of it.')
    await meera.does('pinCircles', { circleIds: [cousins.id, circle.id] })
    expect(await pinsOf(meera)).toEqual([
      [circle.name, 2],
      ['Cousins', 1],
    ])
    expect(await pinsOf(arjun)).toEqual([[circle.name, null]])

    say('Nila lives next door, and can’t pin a circle that isn’t hers. Neither can Arjun.')
    await nila.cannot('pinCircles', { circleIds: [circle.id] })
    await arjun.cannot('pinCircles', { circleIds: [circle.id, cousins.id] })
    expect(await pinsOf(arjun)).toEqual([[circle.name, null]])

    say('Appa tells his story, and the family has something new for Meera. Her cousins have nothing.')
    expect(await atHome(meera)).toMatchObject({ lastArrivedAt: null, hasNew: false })
    const { threadId } = await appaTells(all, family)
    const { items } = await meera.does('seeCircleTimeline', { circleId: circle.id })
    expect(await atHome(meera)).toMatchObject({ lastArrivedAt: items[0]?.arrivedAt, hasNew: true })
    expect(await atHome(meera, cousins.id)).toMatchObject({ lastArrivedAt: null, hasNew: false })

    say('Once she has heard it, it isn’t new any more.')
    await meera.does('markHeard', { threadId, turnId: (await lastIn(meera, threadId)).id })
    expect(await atHome(meera)).toMatchObject({ lastArrivedAt: items[0]?.arrivedAt, hasNew: false })

    say('She leaves the cousins to Kamala. The family moves up, and nothing is pinned twice.')
    const kamala = await all.joins('Kamala', await invites(meera, cousins, 'Kamala'))
    await meera.does('changeMember', { circleId: cousins.id, personId: kamala.id, role: 'core' })
    await meera.does('leaveCircle', { circleId: cousins.id })
    expect(await pinsOf(meera)).toEqual([[circle.name, 1]])
  },
)

journey(
  'Arjun posts about the rain, and it is new for Meera until she has opened it',
  { rules: ['8.11', '8.12', '11.15'] },
  async (all) => {
    const { say } = all
    const { arjun, meera, nila, circle } = await theRamans(all)
    const post = await posts(arjun, 'Rain, at last', [circle])
    const what = { kind: 'post', id: post.id } as const
    const isLit = async (person: Person) =>
      (await person.does('seeCircles')).items.find(({ id }) => id === circle.id)?.hasNew
    const isNew = async (person: Person) =>
      (await person.does('seeCircleTimeline', { circleId: circle.id })).items.find(({ kind }) => kind === 'post')?.isNew

    say('It lights up the family for Meera, and not for Arjun, whose own it is.')
    expect([await isLit(meera), await isNew(meera)]).toEqual([true, true])
    expect([await isLit(arjun), await isNew(arjun)]).toEqual([false, false])

    say('Nila can’t see it, so she can’t have opened it either.')
    await nila.cannot('markSeen', { what })

    say('Meera opens it. Arjun sees his post just as before.')
    const before = await arjun.does('seePost', { postId: post.id })
    await meera.does('markSeen', { what })
    expect([await isLit(meera), await isNew(meera)]).toEqual([false, false])
    expect(await arjun.does('seePost', { postId: post.id })).toEqual(before)
  },
)
