import { expect, it } from 'vitest'
import { put } from '../support/local'
import { finishMedia, startMedia } from '../support/media'
import { WEBM } from '../support/made/voices'
import { madeUpRecording } from '../support/local'
import { appaIn, arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import { createMemory } from '../support/memories'
import { createPost } from '../support/timelines'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('circle')

it('Arjun opens a circle, looks further back, and opens what is on it, also with large letters', async () => {
  const { origin, local, arjun, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  const circleIds = [circle.id]
  for (let day = 1; day <= 20; day += 1)
    must(await createPost(call, { circleIds, text: `Day ${String(day)} by the sea` }))
  const recording = madeUpRecording(9000)
  const { mediaId, uploadUrl } = must(
    await startMedia(call, { kind: 'voice', contentType: WEBM.contentType, bytes: recording.length }),
  )
  expect(await put(uploadUrl, recording)).toMatchObject({ ok: true })
  must(await finishMedia(call, mediaId))
  const grandmother = {
    text: 'Paati and her mango pickle, a recipe nobody may write down.',
    happened: { year: 1974, month: 6 },
  }
  must(await createPost(call, { circleIds, ...grandmother, mediaIds: [mediaId] }))
  must(await createMemory(call, { circleIds, title: 'The old house' }))
  must(await ask(call, { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }))

  await signsIn({ origin, arjun })
  await arjun.open(`${origin}/circles/${circle.id}`)
  await arjun.sees('circle.card')
  await told('Arjun', 'opens the circle')
  const cards = () => arjun.tab.run(`document.querySelectorAll('[data-step="circle.card"]').length`)
  expect(await cards()).toBe(20)
  await arjun.taps('circle.older')
  await expect.poll(cards, { timeout: 10_000 }).toBe(23)
  expect(await arjun.isThere('circle.older')).toBe(false)

  await arjun.holds(360, 640)
  await arjun.needsLetters(24)
  await arjun.sees('circle.card')
  await told('Arjun', 'needs large letters')
  const width = () => arjun.tab.run('document.documentElement.scrollWidth')
  expect(await width()).toBe(360)

  const card = `[...document.querySelectorAll('[data-step="circle.card"]')].find((one) => one.textContent.includes('mango'))`
  await arjun.tab.run(`${card}.click()`)
  await arjun.sees('thing.words')
  await arjun.sees('thing.play')
  expect(await arjun.says('thing.words')).toContain('mango')
  expect(await arjun.tab.run('document.body.innerText')).toContain('June 1974')
  expect(await width()).toBe(360)
  await told('Arjun', 'opens a post')
}, 180_000)
