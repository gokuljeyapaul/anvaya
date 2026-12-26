import { expect, it } from 'vitest'
import { arjunStartsACircle, must } from '../support/people'
import { asksAnswersListens } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('ask')

it('Arjun asks, Appa answers in another browser, and Arjun listens', async () => {
  const { origin, local, arjun, other: appa, told } = played()
  const family = await arjunStartsACircle(local)
  await asksAnswersListens({ origin, arjun, appa, told })

  // It isn't only drawn: the backend has a story by Appa, that Arjun has said is his.
  const { items } = must(await family.arjun('seeThreads', { circleId: family.circle.id }))
  const [asked] = items
  if (!asked) throw new Error('The question never arrived')
  const { turns } = must(await family.arjun('seeThread', { threadId: asked.id }))
  expect(turns).toMatchObject([
    { kind: 'question', hasAudio: true },
    { kind: 'story', hasAudio: true, speakerConfirmed: true },
  ])
}, 180_000)
