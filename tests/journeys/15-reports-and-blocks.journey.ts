import { expect } from 'vitest'
import { appaTells, asks, letterTo, posts, theRamans, writes } from './support/doings'
import { journey } from './support/journey'

journey('Something hurts, and Meera reports it', { rules: ['21.15', '21.16', '21.17'] }, async (all) => {
  const { say, onlyTheseSee } = all
  const { arjun, meera, ravi, nila, vikram, circle } = await theRamans(all)
  const post = await posts(arjun, 'What Meera did in 1996', [circle])
  await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])
  const it = { what: { kind: 'post', id: post.id }, category: 'other' } as const

  say('She reports it. It is gone for her at once, and for nobody else. Arjun hears nothing of it.')
  const report = await meera.does('report', it)
  await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, ravi])
  expect(await arjun.does('seePost', { postId: post.id })).not.toHaveProperty('check')
  expect((await meera.does('seeReports')).items.map(({ id }) => id)).toEqual([report.id])

  say('She takes it back and sees the post again. Nobody else can take it back for her.')
  for (const somebody of [arjun, nila]) await somebody.cannot('takeBackReport', { reportId: report.id })
  await meera.does('takeBackReport', { reportId: report.id })
  await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])

  say('Those outside the circle can’t report what they can’t see.')
  for (const somebody of [nila, vikram]) await somebody.cannot('report', it)

  say(
    'Meera reports it again, and so does Ravi. With two, it is closed for everybody but Arjun, who isn’t told by whom.',
  )
  for (const somebody of [meera, ravi]) await somebody.does('report', it)
  await onlyTheseSee({ kind: 'post', id: post.id }, [arjun])
  const held = await arjun.does('seePost', { postId: post.id })
  expect(held.check).toMatchObject({ status: 'held' })
  for (const { id, name } of [meera, ravi]) {
    for (const secret of [id, name]) expect(JSON.stringify({ ...held, text: '' })).not.toContain(secret)
  }
})

journey('Meera blocks Arjun, and he never finds out', { rules: ['21.18'] }, async (all) => {
  const { say, onlyTheseSee, place } = all
  const { arjun, meera, ravi, nila, circle } = await theRamans(all)

  say('She blocks him. What he shares with the circle is hidden from her, and the others see it.')
  await nila.cannot('block', { personId: meera.id })
  await meera.does('block', { personId: arjun.id })
  expect((await meera.does('seeBlocked')).items.map(({ personId }) => personId)).toEqual([arjun.id])
  const post = await posts(arjun, 'For everybody', [circle])
  await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, ravi])

  say('He writes to her and asks her something. Neither arrives, and to him both look as they do with Ravi.')
  const [toHer, toRavi] = [
    await writes(arjun, circle, meera, { text: 'Why?' }),
    await writes(arjun, circle, ravi, { text: 'Hm' }),
  ]
  const { thread } = await asks(arjun, circle, meera.id, { text: 'Are you angry?' })
  await onlyTheseSee({ kind: 'letter', id: toHer.id }, [arjun])
  await onlyTheseSee({ kind: 'thread', id: thread.id }, [arjun])
  const how = async (letterId: string) =>
    (await arjun.does('seeLetter', { letterId })).deliveries?.map(({ status }) => status)
  await place.eventually(async () => {
    expect(await how(toHer.id)).toEqual(await how(toRavi.id))
  })
  expect(JSON.stringify(await arjun.does('seeCircle', { circleId: circle.id }))).not.toMatch(/block/i)

  say('He tries to end a block himself, just in case. He hears nothing new, and she still doesn’t see his post.')
  await arjun.does('unblock', { personId: meera.id })
  await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, ravi])

  say('She can’t write to him either while she blocks him.')
  await meera.cannot('sendLetter', letterTo(circle, arjun, { text: 'Hello' }), 'you_blocked_them')

  say('She lets him back in, and sees what he shared.')
  await meera.does('unblock', { personId: arjun.id })
  await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])
})

journey('Arjun, who runs the circle, takes things out of it', { rules: ['21.19'] }, async (all) => {
  const { say, onlyTheseSee } = all
  const family = await theRamans(all)
  const { arjun, meera, ravi, nila, circle } = family
  const { storyId } = await appaTells(all, family)
  const post = await posts(meera, 'Our old quarrel', [circle])
  const about = { title: 'The quarrel', text: null, happened: null, things: [], circleIds: [circle.id] }
  const memory = await meera.does('createMemory', about)
  const things = [
    ['takeOutPost', { circleId: circle.id, postId: post.id }],
    ['takeOutMemory', { circleId: circle.id, memoryId: memory.id }],
    ['takeOutStory', { circleId: circle.id, turnId: storyId }],
  ] as const

  say('Ravi, who runs nothing, can take nothing out. Nor can Nila, who runs another circle.')
  for (const [name, input] of things) {
    for (const somebody of [ravi, nila]) await somebody.cannot(name, input as never)
    await arjun.does(name, input as never)
  }

  say('Arjun can. The post and the memory are Meera’s alone again, and Appa’s story is left with whoever asked for it.')
  await onlyTheseSee({ kind: 'post', id: post.id }, [meera])
  await onlyTheseSee({ kind: 'memory', id: memory.id }, [meera])
  await onlyTheseSee({ kind: 'turn', id: storyId }, [arjun])

  say('She can’t simply share them there again.')
  const there = { postId: post.id, circleId: circle.id }
  const { mark } = await meera.does('seePostSharing', there)
  await meera.cannot('sharePost', { ...there, mark }, 'taken_out')
})
