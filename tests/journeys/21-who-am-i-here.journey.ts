import { expect } from 'vitest'
import { posts, theRamans, theWaitGoesBy, writes } from './support/doings'
import { journey } from './support/journey'
import type { Journey } from './support/journey'
import type { Person } from './support/person'

type Home = Pick<Awaited<ReturnType<typeof theRamans>>['circle'], 'id'>
const BUJJI = { name: 'Bujji', ageBand: '4-6', iAmTheirGuardian: true } as const

/** What somebody reads beside another in a circle. */
async function tagOf(viewer: Person, { id: circleId }: Home, { id }: Pick<Person, 'id'>) {
  const { items } = await viewer.does('seeMembers', { circleId })
  return items.find((member) => member.id === id)?.tag ?? null
}

/** Meera runs the family's circle with Arjun, has a daughter, and works with Ravi, who runs their office's circle. */
async function twoWorlds(all: Journey) {
  const family = await theRamans(all)
  const { arjun, meera, ravi, circle } = family
  await arjun.does('changeMember', { circleId: circle.id, personId: meera.id, role: 'core' })
  const office = await ravi.does('startCircle', { name: 'The office', withoutChildren: true })
  const child = await meera.does('createChild', { circleId: circle.id, ...BUJJI })
  return { ...family, office, child }
}

async function comesToWork(
  ravi: Person,
  { id: circleId }: Home,
  person: Person,
  tag?: { of: null; what: 'colleague' },
) {
  const who = { kind: 'new', name: person.name, callName: person.name, language: 'en-IN', ...(tag && { tag }) } as const
  const { linkUrl } = await ravi.does('invite', { circleId, who })
  await person.with(linkUrl ?? '').does('acceptInvitation')
}

journey(
  'Arjun is Chotu at home, and a colleague at work',
  { rules: ['30.1', '30.2', '30.3', '30.4', '30.7'], needs: [] },
  async (all) => {
    const { say, phone } = all
    const { arjun, meera, ravi, nila, circle, office } = await twoWorlds(all)

    say('At home he says that he is Chotu. Ravi is there too, and nobody outside reads it.')
    await arjun.does('setMyTag', { circleId: circle.id, tag: { words: 'Chotu' } })
    for (const somebody of [arjun, meera, ravi])
      expect(await tagOf(somebody, circle, arjun)).toMatchObject({ words: 'Chotu' })
    for (const asks of ['seeMyTag', 'removeMyTag'] as const) await nila.cannot(asks, { circleId: circle.id })
    await nila.cannot('setMyTag', { circleId: circle.id, tag: { words: 'Me too' } })
    await phone().cannot('seeMyTag', { circleId: circle.id }, 'sign_in_required')

    say('Ravi invites him to the office as a colleague. Only Arjun reads that, until he says so himself.')
    await comesToWork(ravi, office, arjun, { of: null, what: 'colleague' })
    expect(await arjun.does('seeMyTag', { circleId: office.id })).toMatchObject({
      tag: null,
      suggested: { what: 'colleague' },
    })
    expect(await tagOf(ravi, office, arjun)).toBeNull()
    await arjun.does('setMyTag', { circleId: office.id, tag: { of: null, what: 'colleague' } })
    expect(await tagOf(ravi, office, arjun)).toMatchObject({ of: null, what: 'colleague' })
    expect(await tagOf(ravi, circle, arjun)).toMatchObject({ words: 'Chotu' })

    say('Ravi says that he is Meera’s friend, and she takes that away. When she leaves, nobody is named after her.')
    const ofMeera = { kind: 'member', id: meera.id } as const
    await ravi.does('setMyTag', { circleId: circle.id, tag: { of: ofMeera, what: 'friend' } })
    await ravi.cannot('takeOutTag', { circleId: circle.id, personId: arjun.id })
    await meera.does('takeOutTag', { circleId: circle.id, personId: ravi.id })
    expect(await tagOf(arjun, circle, ravi)).toBeNull()
    await arjun.does('setMyTag', { circleId: circle.id, tag: { of: ofMeera, what: 'husband' } })
    expect(await tagOf(ravi, circle, arjun)).toMatchObject({ of: { name: 'Meera' }, what: 'husband' })
    await meera.does('leaveCircle', { circleId: circle.id })
    expect(await tagOf(ravi, circle, arjun)).toMatchObject({ of: null, what: 'husband' })
    await arjun.does('removeMyTag', { circleId: circle.id })
    expect(await tagOf(ravi, circle, arjun)).toBeNull()
  },
)

journey(
  'Two parents, and where their daughter may be',
  { rules: ['30.5', '30.8', '30.9', '30.10', '30.11', '30.12', '30.13'], needs: ['time'] },
  async (all) => {
    const { say, place, phone, onlyTheseSee } = all
    const { arjun, meera, ravi, nila, circle, office, child } = await twoWorlds(all)
    const [about, here] = [{ childId: child.id }, { childId: child.id, circleId: circle.id }]

    say('At first the child is nowhere, not even at home, and nobody can tell that there is one.')
    expect((await meera.does('seeChildCircles', about)).items).toEqual([])
    const forHer = {
      text: 'I drew a mango',
      mediaIds: [],
      happened: null,
      circleIds: [circle.id],
      forChildId: child.id,
    }
    await meera.cannot('createPost', forHer, 'child_not_allowed_here')
    await arjun.cannot('createPost', forHer)
    await arjun.cannot('setMyTag', { circleId: circle.id, tag: { of: { kind: 'child', id: child.id }, what: 'dad' } })

    say('Meera says yes to home. Everybody there reads the nickname, and nobody else.')
    await meera.does('allowChild', here)
    const { items: children } = await ravi.does('seeCircleChildren', { circleId: circle.id })
    expect(children).toEqual([{ id: child.id, name: 'Bujji', parents: [{ personId: meera.id, name: 'Meera' }] }])
    await nila.cannot('seeCircleChildren', { circleId: circle.id })
    for (const asks of ['seeChildCircles', 'seeParents'] as const) await arjun.cannot(asks, about)
    for (const asks of ['allowChild', 'keepChildOut'] as const) await arjun.cannot(asks, here)
    const post = await posts(meera, 'I drew a mango', [circle], { forChildId: child.id })
    const letter = await writes(meera, circle, ravi, { text: 'And one for you', forChildId: child.id })
    await theWaitGoesBy(place)
    await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])

    say('She asks Ravi by mistake, and takes that back. Then she asks Arjun, and he says yes himself.')
    await arjun.cannot('askParent', { ...about, personId: ravi.id })
    await meera.does('askParent', { ...about, personId: ravi.id })
    await arjun.cannot('takeBackAsking', { ...about, personId: ravi.id })
    await meera.does('takeBackAsking', { ...about, personId: ravi.id })
    await ravi.cannot('stepBack', about)
    await ravi.cannot('becomeParent', { ...about, iAmTheirGuardian: true, circleIds: [circle.id] })
    await meera.does('askParent', { ...about, personId: arjun.id })
    expect((await arjun.does('seeParentRequests')).items).toMatchObject([
      { childId: child.id, name: 'Bujji', askedBy: { name: 'Meera' }, circles: [{ circleId: circle.id }] },
    ])
    await phone().cannot('seeParentRequests', {}, 'sign_in_required')
    await arjun.does('becomeParent', { ...about, iAmTheirGuardian: true, circleIds: [circle.id] })
    expect((await meera.does('seeParents', about)).items).toMatchObject([
      { name: 'Meera', hasAgreed: true },
      { name: 'Arjun', hasAgreed: true },
    ])
    await onlyTheseSee({ kind: 'child', id: child.id }, [arjun, meera])
    await arjun.does('setMyTag', { circleId: circle.id, tag: { of: { kind: 'child', id: child.id }, what: 'dad' } })
    expect(await tagOf(ravi, circle, arjun)).toMatchObject({ of: { name: 'Bujji' }, what: 'dad' })

    say('The office is without children, so no child can be let in or named there.')
    await comesToWork(ravi, office, arjun)
    await arjun.cannot('allowChild', { ...about, circleId: office.id }, 'circle_without_children')
    await arjun.cannot(
      'setMyTag',
      { circleId: office.id, tag: { of: { kind: 'child', id: child.id }, what: 'dad' } },
      'circle_without_children',
    )
    await arjun.cannot('changeCircle', { circleId: office.id, withoutChildren: false })
    expect(await ravi.does('seeCircle', { circleId: office.id })).toMatchObject({ withoutChildren: true })

    say('One no is enough. All that was for her goes from the family at once, and stays Meera’s own.')
    await arjun.does('keepChildOut', here)
    expect((await meera.does('seeChildCircles', about)).items).toMatchObject([
      { circleId: circle.id, isAllowed: false, saidYes: true, waitsFor: [{ name: 'Arjun' }] },
    ])
    await onlyTheseSee({ kind: 'post', id: post.id }, [meera])
    expect(await ravi.does('seeLetter', { letterId: letter.id })).not.toHaveProperty('forChild')
    expect((await ravi.does('seeCircleChildren', { circleId: circle.id })).items).toEqual([])

    say('Both say yes again, until the circle is made one without children.')
    await arjun.does('allowChild', here)
    expect((await ravi.does('seeCircleChildren', { circleId: circle.id })).items).toHaveLength(1)
    await meera.does('changeCircle', { circleId: circle.id, withoutChildren: true })
    expect((await meera.does('seeChildCircles', about)).items).toEqual([])
    expect(await tagOf(ravi, circle, arjun)).toMatchObject({ of: null, what: 'dad' })

    say('Neither can remove the child from the other. Arjun steps back, and the profile stays with Meera.')
    await meera.cannot('removeChild', about, 'not_only_parent')
    await arjun.does('stepBack', about)
    await onlyTheseSee({ kind: 'child', id: child.id }, [meera])
    await meera.cannot('stepBack', about, 'last_parent')
    await meera.does('removeChild', about)
  },
)
