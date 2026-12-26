import { expect } from 'vitest'
import { appaTells, posts, sends, shares, theRamans, theWaitGoesBy } from './support/doings'
import { journey } from './support/journey'

journey(
  'Ravi gathers a summer in a memory',
  { rules: ['15.1', '15.2', '15.3', '15.4', '27.1', '27.7'], needs: ['time'] },
  async (all) => {
    const { say, place, onlyTheseSee } = all
    const family = await theRamans(all)
    const { arjun, meera, ravi, nila, circle } = family
    const { storyId } = await appaTells(all, family)
    const [open, secret] = [await posts(ravi, 'The mango tree', [circle]), await posts(ravi, 'What I really thought')]
    const mediaId = await sends(place, ravi, 'picture')

    say('He puts a post, Appa’s story, a picture and something private under one title. At first nobody else sees it.')
    const things = [
      { kind: 'post', id: open.id },
      { kind: 'turn', id: storyId },
      { kind: 'media', id: mediaId },
      { kind: 'post', id: secret.id },
    ] as const
    const words = { title: 'Summer', text: 'All of us', happened: { year: 1999 }, things: [...things] }
    const memory = await ravi.does('createMemory', { ...words, circleIds: [] })
    const memoryId = memory.id
    await onlyTheseSee({ kind: 'memory', id: memoryId }, [ravi])

    say('He shares it with the family. They see three things, and that there is something more he keeps to himself.')
    const there = { memoryId, circleId: circle.id }
    const { mark } = await ravi.does('seeMemorySharing', there)
    for (const somebody of [arjun, nila]) await somebody.cannot('seeMemorySharing', there)
    await arjun.cannot('shareMemory', { ...there, mark })
    await ravi.cannot('shareMemory', { ...there, mark: 'something he never saw' }, 'look_again')
    await shares(ravi, { memoryId }, circle)
    await onlyTheseSee({ kind: 'memory', id: memoryId }, [ravi])
    await onlyTheseSee({ kind: 'file', id: mediaId }, [ravi])
    await theWaitGoesBy(place)
    await onlyTheseSee({ kind: 'memory', id: memoryId }, [arjun, meera, ravi])
    await onlyTheseSee({ kind: 'file', id: mediaId }, [arjun, meera, ravi])
    await onlyTheseSee({ kind: 'post', id: secret.id }, [ravi])
    const seen = await arjun.does('seeMemory', { memoryId })
    expect(seen.things.map(({ id }) => id)).toEqual([open.id, storyId, mediaId])
    expect(seen).toMatchObject({ someForOthers: true, changedAt: null })
    expect(JSON.stringify(seen)).not.toContain(secret.id)

    say('He deletes the post about the tree. It is gone from the memory too.')
    await ravi.does('deletePost', { postId: open.id })
    const now = await ravi.does('seeMemory', { memoryId })
    expect(now.things.map(({ id }) => id)).toEqual([storyId, mediaId, secret.id])

    say(
      'He changes the title on one phone. His other phone is behind, and has to look again before it can change anything.',
    )
    const change = { ...words, memoryId, things: [...things.slice(1)], changedAt: now.changedAt ?? '' }
    await meera.cannot('changeMemory', { ...change, title: 'Hers' })
    await ravi.does('changeMemory', { ...change, title: 'The long summer' })
    await ravi.cannot('changeMemory', { ...change, title: 'From the old phone', things: [] }, 'look_again')
    expect(await place.eventually(() => meera.does('seeMemory', { memoryId }))).toMatchObject({
      title: 'The long summer',
    })
    expect((await ravi.does('seeMemories')).items.map(({ id }) => id)).toEqual([memoryId])
    expect((await meera.does('seeMemories')).items).toEqual([])

    say('He takes it out of the family, and then deletes it.')
    await nila.cannot('seeCircleMemories', { circleId: circle.id })
    await nila.cannot('unshareMemory', { memoryId, circleId: circle.id })
    await ravi.does('unshareMemory', { memoryId, circleId: circle.id })
    await onlyTheseSee({ kind: 'memory', id: memoryId }, [ravi])
    await arjun.cannot('deleteMemory', { memoryId })
    await ravi.does('deleteMemory', { memoryId })
    await onlyTheseSee({ kind: 'memory', id: memoryId }, [])
    await onlyTheseSee({ kind: 'turn', id: storyId }, [arjun, meera, ravi])
  },
)
