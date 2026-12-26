import { expect } from 'vitest'
import { posts, sends, shares, theRamans, theWaitGoesBy } from './support/doings'
import { journey } from './support/journey'

journey(
  'Meera writes something for herself, shares it, corrects it and takes it back',
  { rules: ['12.2', '12.4', '13.1', '13.3', '13.7', '13.8', '13.10', '27.1', '27.7', '27.9'], needs: ['time'] },
  async (all) => {
    const { say, place, phone, onlyTheseSee } = all
    const { arjun, meera, ravi, nila, vikram, circle } = await theRamans(all)
    const cousins = await meera.does('startCircle', { name: 'Cousins' })

    say('Meera posts a picture and a few words for herself. Nobody else finds either.')
    const mediaId = await sends(place, meera, 'picture')
    const post = await posts(meera, 'The well in June', [], { mediaIds: [mediaId], happened: { year: 1974, month: 6 } })
    await onlyTheseSee({ kind: 'post', id: post.id }, [meera])
    await onlyTheseSee({ kind: 'file', id: mediaId }, [meera])
    expect((await meera.does('seePosts', { private: true })).items.map(({ id }) => id)).toEqual([post.id])

    say(
      'She shares it with the family. They see the words, the picture and when it was, and nobody outside sees anything.',
    )
    const there = { postId: post.id, circleId: circle.id }
    const { people, mark } = await meera.does('seePostSharing', there)
    expect(people.map(({ name }) => name).toSorted()).toEqual(['Arjun', 'Raman', 'Ravi'])
    for (const somebody of [arjun, nila, vikram]) await somebody.cannot('seePostSharing', there)
    await arjun.cannot('sharePost', { ...there, mark })
    await meera.cannot('sharePost', { ...there, mark: 'something she never saw' }, 'look_again')
    await shares(meera, { postId: post.id }, circle)
    await shares(meera, { postId: post.id }, cousins)

    say('For ten minutes she can still think again. Until then nobody else finds it, and only she reads that it waits.')
    await onlyTheseSee({ kind: 'post', id: post.id }, [meera])
    await onlyTheseSee({ kind: 'file', id: mediaId }, [meera])
    expect((await meera.does('seePost', { postId: post.id })).waits).toHaveLength(2)
    await theWaitGoesBy(place)
    await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera, ravi])
    await onlyTheseSee({ kind: 'file', id: mediaId }, [arjun, meera, ravi])
    const seen = await arjun.does('seePost', { postId: post.id })
    expect(seen).toMatchObject({ text: 'The well in June', happened: { year: 1974, month: 6 }, changed: false })
    expect([seen.circles, seen.createdAt], 'where else it is shared, and when it was written').toEqual([null, null])
    expect(JSON.stringify(await arjun.does('seeTimeline'))).not.toContain('Cousins')
    expect((await meera.does('seePosts', { private: true })).items).toEqual([])

    say('Arjun leaves the page open. Whoever isn’t signed in is told nothing of what changes.')
    const { next: since } = await arjun.does('seeChanges')
    await phone().cannot('seeChanges', { since }, 'sign_in_required')

    say('She corrects the year. The others see that it was changed, and never when.')
    await ravi.cannot('changePost', { postId: post.id, text: 'Mine now' })
    await meera.does('changePost', { postId: post.id, happened: { year: 1975 } })
    const corrected = await arjun.does('seePost', { postId: post.id })
    expect(corrected).toMatchObject({ text: 'The well in June', happened: { year: 1975 }, changed: true })

    say('She takes it out of the family again. It is hers alone, and the picture goes with it.')
    await ravi.cannot('unsharePost', { postId: post.id, circleId: circle.id })
    await meera.does('unsharePost', { postId: post.id, circleId: circle.id })
    expect((await arjun.does('seeChanges', { since })).gone, 'what his page takes away by itself').toContainEqual({
      kind: 'post',
      id: post.id,
    })
    await onlyTheseSee({ kind: 'post', id: post.id }, [meera])
    await onlyTheseSee({ kind: 'file', id: mediaId }, [meera])

    say('She deletes it, and there is neither a post nor a picture any more.')
    for (const somebody of [arjun, nila, vikram]) await somebody.cannot('deletePost', { postId: post.id })
    await meera.does('deletePost', { postId: post.id })
    await onlyTheseSee({ kind: 'post', id: post.id }, [])
    await onlyTheseSee({ kind: 'file', id: mediaId }, [])
  },
)

journey('Files of every kind', { rules: ['12.1', '12.2'] }, async (all) => {
  const { say, place, phone, onlyTheseSee } = all
  const { arjun, meera, ravi, nila, circle } = await theRamans(all)

  say('Ravi posts a picture, a voice and a film. The family can open all three.')
  const mediaIds = [
    await sends(place, ravi, 'picture'),
    await sends(place, ravi, 'voice'),
    await sends(place, ravi, 'video'),
  ]
  await posts(ravi, null, [circle], { mediaIds })
  for (const id of mediaIds) await onlyTheseSee({ kind: 'file', id }, [arjun, meera, ravi])
  const { url, expiresAt } = await meera.does('seeMedia', { mediaId: mediaIds[0] ?? '' })
  expect(await place.open(url ?? '')).not.toBeNull()
  expect(Date.parse(expiresAt ?? '') - Date.now(), 'how long the address works').toBeLessThan(24 * 3_600_000)

  say('A program is refused, whatever it calls itself.')
  await ravi.cannot('startMedia', { kind: 'picture', contentType: 'application/zip', bytes: 100 }, 'file_type_refused')
  const liar = await sends(place, ravi, 'picture', ['image/jpeg', () => new TextEncoder().encode('#!/bin/sh and more')])
  expect(await ravi.does('seeMedia', { mediaId: liar })).toMatchObject({ status: 'refused', url: null })

  say('One he never used is his to delete, and nobody else can touch it.')
  const spare = await ravi.does('startMedia', { kind: 'picture', contentType: 'image/jpeg', bytes: 100 })
  for (const somebody of [arjun, nila]) {
    await somebody.cannot('finishMedia', { mediaId: spare.mediaId, status: 'sent' })
    await somebody.cannot('deleteMedia', { mediaId: spare.mediaId })
  }
  await phone().cannot('seeMedia', { mediaId: spare.mediaId }, 'sign_in_required')
  await ravi.does('deleteMedia', { mediaId: spare.mediaId })
  await ravi.cannot('seeMedia', { mediaId: spare.mediaId })
})
