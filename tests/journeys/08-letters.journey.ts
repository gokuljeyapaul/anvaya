import { expect } from 'vitest'
import { letterTo, posts, sends, theRamans, writes } from './support/doings'
import type { Ramans } from './support/doings'
import { journey } from './support/journey'
import type { Person } from './support/person'

const lives = (person: Person, name: string, country: string, timeZone: string) =>
  person.does('updateProfile', {
    name: person.name,
    language: 'en-IN',
    city: { name, country },
    timeZone,
    pictureId: null,
  })
const comingTo = async (person: Person) => (await person.does('seeEnvelopes')).items
const homes = async ({ arjun, meera, ravi }: Ramans) => {
  await lives(arjun, 'Chennai', 'IN', 'Asia/Kolkata')
  await lives(meera, 'Singapore', 'SG', 'Asia/Singapore')
  await lives(ravi, 'Berlin', 'DE', 'Europe/Berlin')
}

journey('A letter that arrives at once, to one person and to everyone', { rules: ['13.3', '12.2'] }, async (all) => {
  const { say, place, onlyTheseSee } = all
  const { arjun, meera, ravi, nila, vikram, circle } = await theRamans(all)

  say('Arjun writes to Meera and puts a picture in. Only the two of them can read it or open the picture.')
  const picture = await sends(place, arjun, 'picture')
  const letter = await writes(arjun, circle, meera, { text: 'The jackfruit is ripe', mediaIds: [picture] })
  await onlyTheseSee({ kind: 'letter', id: letter.id }, [arjun, meera])
  await onlyTheseSee({ kind: 'file', id: picture }, [arjun, meera])
  expect(
    (await meera.does('seeLetter', { letterId: letter.id })).deliveries,
    'how it went is for its sender',
  ).toBeNull()

  say('Another is for everyone in the circle. Nila and Vikram aren’t in it, so they can’t send one there either.')
  const toAll = await writes(ravi, circle, 'everyone', { text: 'The trains run again' })
  await onlyTheseSee({ kind: 'letter', id: toAll.id }, [arjun, meera, ravi])
  for (const somebody of [nila, vikram]) {
    await somebody.cannot('sendLetter', letterTo(circle, 'everyone', { text: 'Hello' }))
  }

  say('Meera removes her copy. Arjun still has his.')
  await ravi.cannot('removeLetter', { letterId: letter.id })
  await meera.does('removeLetter', { letterId: letter.id })
  await onlyTheseSee({ kind: 'letter', id: letter.id }, [arjun])
  await arjun.cannot('takeBackLetter', { letterId: letter.id }, 'letter_landed')
})

journey('Letters by post, and one taken back on its way', { rules: ['14.2', '14.3'] }, async (all) => {
  const { say, onlyTheseSee } = all
  const family = await theRamans(all)
  const { arjun, meera, ravi, circle } = family

  say('Arjun wants to send a letter by post, and Anvaya asks where Meera lives.')
  await arjun.cannot('sendLetter', letterTo(circle, meera, { text: 'Slowly', sendAs: 'post' }), 'city_needed')
  await homes(family)

  say('Now it is on its way. Meera sees an envelope with his name and a day, and nothing of what is inside.')
  const letter = await writes(arjun, circle, meera, { text: 'Slowly, like before', sendAs: 'post' })
  const [envelope] = await comingTo(meera)
  expect(envelope).toMatchObject({ id: letter.id, from: { personId: arjun.id }, onItsWay: true })
  expect(JSON.stringify(await meera.does('seeEnvelopes'))).not.toContain('Slowly')
  expect(await comingTo(ravi)).toEqual([])
  await onlyTheseSee({ kind: 'letter', id: letter.id }, [arjun])

  say('He takes it back. The envelope is gone, and nobody is told that there was one.')
  await meera.cannot('takeBackLetter', { letterId: letter.id })
  await arjun.does('takeBackLetter', { letterId: letter.id })
  expect(await comingTo(meera)).toEqual([])
  await onlyTheseSee({ kind: 'letter', id: letter.id }, [])
})

journey(
  'Letters by post and for a birthday land on their day',
  { rules: ['14.1', '14.2', '14.3', '14.4', '14.5'], needs: ['time'] },
  async (all) => {
    const { say, place, onlyTheseSee } = all
    const family = await theRamans(all)
    const { arjun, meera, ravi, circle } = family
    await homes(family)

    say('Arjun posts one letter to Meera, one to Ravi, and one that is to be opened in ten days.')
    const toMeera = await writes(arjun, circle, meera, { text: 'To Singapore', sendAs: 'post' })
    const toRavi = await writes(arjun, circle, ravi, { text: 'To Berlin', sendAs: 'post' })
    const at = new Date(Date.now() + 10 * 86_400_000).toISOString()
    const birthday = await writes(arjun, circle, meera, { text: 'Happy birthday', sendAs: { at } })
    for (const { id } of [toMeera, toRavi, birthday]) await onlyTheseSee({ kind: 'letter', id }, [arjun])
    expect((await comingTo(meera)).map(({ id }) => id)).toEqual([toMeera.id, birthday.id])

    say('Ravi leaves the circle before his arrives.')
    await ravi.does('leaveCircle', { circleId: circle.id })

    say('After four days Meera can read hers. Ravi’s is never delivered, and the birthday is still to come.')
    await place.daysPass(4)
    await onlyTheseSee({ kind: 'letter', id: toMeera.id }, [arjun, meera])
    await onlyTheseSee({ kind: 'letter', id: toRavi.id }, [arjun])
    expect((await arjun.does('seeLetter', { letterId: toRavi.id })).deliveries).toMatchObject([
      { status: 'not_delivered' },
    ])
    expect((await comingTo(meera)).map(({ id }) => id)).toEqual([birthday.id])
    await arjun.cannot('takeBackLetter', { letterId: toMeera.id }, 'letter_landed')

    say('On the day, the birthday letter is there, once.')
    await place.daysPass(7)
    await onlyTheseSee({ kind: 'letter', id: birthday.id }, [arjun, meera])
    expect((await meera.does('seeLetters')).items.map(({ text }) => text)).toEqual(['Happy birthday', 'To Singapore'])
    expect(await comingTo(meera)).toEqual([])
  },
)

journey('Somebody who left still has their own letters', { rules: ['8.5', '9.9'] }, async (all) => {
  const { say, onlyTheseSee } = all
  const { arjun, meera, ravi, circle } = await theRamans(all)
  say('Ravi wrote to Meera, and posted for all. Then he leaves the circle.')
  const letter = await writes(ravi, circle, meera, { text: 'Goodbye for now' })
  const post = await posts(meera, 'We will miss you', [circle])
  await onlyTheseSee({ kind: 'letter', id: letter.id }, [ravi, meera])
  await ravi.does('leaveCircle', { circleId: circle.id })

  say('What was shared with the circle is closed to him at once.')
  await onlyTheseSee({ kind: 'post', id: post.id }, [arjun, meera])
  await ravi.cannot('sendLetter', letterTo(circle, 'everyone', { text: 'Hello' }))
})
