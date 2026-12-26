import { expect } from 'vitest'
import { asks, posts, theRamans, theWaitGoesBy } from './support/doings'
import { journey } from './support/journey'

journey(
  'Paati comes into the circle without an account, and is asked for Kuttima',
  { rules: ['11.13', '17.11', '27.2'], needs: ['time'] },
  async (all) => {
    const { say, onlyTheseSee, place, phone } = all
    const { arjun, meera, ravi, nila, vikram, circle } = await theRamans(all)

    say('Arjun adds Paati to the circle that is there already. Only who runs it can.')
    const paati = { circleId: circle.id, name: 'Kamala', callName: 'Paati', language: 'ta-IN' } as const
    for (const somebody of [meera, nila, vikram]) await somebody.cannot('addMember', paati)
    const added = await arjun.does('addMember', paati)
    expect(added).toMatchObject({ name: 'Kamala', callName: 'Paati', joined: false })
    expect((await ravi.does('seeCircle', { circleId: circle.id })).members.map(({ name }) => name)).toContain('Kamala')

    say('Meera asks Ravi something for her daughter. He sees whom it is for, and nobody else can ask for that child.')
    await arjun.does('changeMember', { circleId: circle.id, personId: meera.id, role: 'core' })
    const child = await meera.does('createChild', {
      circleId: circle.id,
      name: 'Kuttima',
      ageBand: '4-6',
      iAmTheirGuardian: true,
    })
    await meera.does('allowChild', { childId: child.id, circleId: circle.id })
    const question = { circleId: circle.id, withoutJoining: false, forChildId: child.id } as const
    const said = { kind: 'text', text: 'Were you ever afraid of the dark?' } as const
    await arjun.cannot('ask', { ...question, tellerId: added.id, question: said })
    const { thread } = await meera.does('ask', { ...question, tellerId: ravi.id, question: said })

    say('For ten minutes only she knows of it. One she thinks better of, she stops, and nobody else can.')
    await onlyTheseSee({ kind: 'thread', id: thread.id }, [meera])
    expect((await meera.does('seeThread', { threadId: thread.id })).turns[0]?.opensAt).toBeDefined()
    await ravi.cannot('reply', { threadId: thread.id, said })
    const { thread: other } = await meera.does('ask', { ...question, tellerId: ravi.id, question: said })
    const turnId = other.turns[0]?.id ?? ''
    for (const somebody of [arjun, ravi, nila, vikram]) await somebody.cannot('deleteTurn', { turnId })
    await meera.does('deleteTurn', { turnId })

    say('The link for Paati opens nothing until then either.')
    const forPaati = { ...question, withoutJoining: true, tellerId: added.id, question: said }
    const { linkUrl } = await meera.does('ask', forPaati)
    const paatisPhone = phone('Paati', linkUrl)
    await paatisPhone.cannot('seeQuestion', {}, 'link_unusable')
    await theWaitGoesBy(place)
    expect(await paatisPhone.does('seeQuestion')).toMatchObject({ askedBy: 'Meera', forChild: { name: 'Kuttima' } })
    await meera.cannot('deleteTurn', { turnId: thread.turns[0]?.id ?? '' })
    await onlyTheseSee({ kind: 'thread', id: other.id }, [])
    await onlyTheseSee({ kind: 'thread', id: thread.id }, [meera, ravi])
    const [asked] = (await ravi.does('seeThread', { threadId: thread.id })).turns
    expect(asked).toMatchObject({ author: { name: 'Meera' }, forChild: { name: 'Kuttima' } })
    expect(JSON.stringify(asked)).not.toContain(child.id)
  },
)

journey('Arjun and Meera give their conversation a title', { rules: ['5.4'] }, async (all) => {
  const { say, place } = all
  const { arjun, meera, ravi, nila, vikram, circle } = await theRamans(all)

  say('Arjun asks, Meera tells, and he calls it "The well". Ravi, who hears the story, reads that too.')
  const { thread } = await asks(arjun, circle, meera.id)
  const threadId = thread.id
  const story = await meera.does('reply', { threadId, said: { kind: 'text', text: 'I fell into the well.' } })
  await arjun.does('confirmSpeaker', { turnId: story.id })
  const { changedAt = '' } = await arjun.does('seeThread', { threadId })
  await arjun.does('renameThread', { threadId, title: 'The well', changedAt })
  await place.eventually(async () => {
    expect((await ravi.does('seeThread', { threadId })).title).toBe('The well')
  })

  say('Only the two who talk can change it. Meera’s phone is behind, so she has to look again first.')
  for (const somebody of [ravi, nila, vikram]) {
    await somebody.cannot('renameThread', { threadId, title: 'Mine', changedAt })
  }
  await meera.cannot('renameThread', { threadId, title: 'My fall', changedAt }, 'look_again')
  const now = await meera.does('seeThread', { threadId })
  await meera.does('renameThread', { threadId, title: null, changedAt: now.changedAt ?? '' })
  expect((await ravi.does('seeThread', { threadId })).title).toBeUndefined()
})

journey('Ravi looks at one year only', { rules: ['13.11'] }, async (all) => {
  const { say } = all
  const { arjun, ravi, circle } = await theRamans(all)

  say('There are posts from two years. He asks for one of them, by when things happened, and gets only that.')
  await posts(arjun, 'The old roof', [circle], { happened: { year: 1974, month: 6 } })
  await posts(arjun, 'The new roof', [circle], { happened: { year: 2010 } })
  const { items } = await ravi.does('seeCircleTimeline', {
    circleId: circle.id,
    order: 'happened',
    from: '1974-01-01',
    to: '1974-12-31',
  })
  expect(items.map(({ post }) => post?.text)).toEqual(['The old roof'])
})
