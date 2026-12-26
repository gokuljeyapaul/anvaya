import { expect, it } from 'vitest'
import { arjunStartsACircle, must } from '../support/people'
import { createPost, writes } from '../support/timelines'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('time')

const chooses = (step: string, value: string) => `(() => {
  const field = document.querySelector('[data-step="${step}"]')
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, '${value}')
  field.dispatchEvent(new Event('change', { bubbles: true }))
})()`

it('Arjun sees his own time, keeps a memory from June 1974 for himself, and finds it again', async () => {
  const { origin, local, arjun, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  await writes(call, 'The mango tree is in flower', [circle])
  const wedding = { text: 'Amma and Appa got married', happened: { year: 1968, month: 9, day: 12 } }
  must(await createPost(call, { ...wedding, mediaIds: [], circleIds: [circle.id] }))
  must(await createPost(call, { text: 'I miss the sea', mediaIds: [], happened: null, circleIds: [] }))
  const text = async () => String(await arjun.tab.run('document.querySelector("main").innerText'))
  const whose = async () =>
    (await arjun.tab.run(
      `[...document.querySelectorAll('[data-step="timeline.who"]')].map((one) => one.innerText.trim())`,
    )) as string[]

  await signsIn({ origin, arjun })
  await arjun.taps('me.open')
  await arjun.taps('timeline.open')
  await arjun.sees('circle.card')
  expect(await arjun.tab.run('location.pathname')).toBe('/me/timeline')
  // The last one first. Only the words say which is which, never a colour alone.
  expect(await whose()).toEqual(['Only you have this', 'In Raman family', 'In Raman family'])
  await told('Arjun', 'sees his own time, private and shared')

  await arjun.taps('memory.open')
  await arjun.types('memory.title', 'The mango summer')
  await arjun.types('memory.words', 'We climbed over the wall, and Paati saw us.')
  await arjun.types('memory.year', '1974')
  await arjun.sees('memory.month')
  await arjun.tab.run(chooses('memory.month', '6'))
  await told('Arjun', 'writes a memory and knows only the month')
  await arjun.taps('memory.keep')
  await expect.poll(text, { timeout: 10_000 }).toContain('June 1974')
  expect(await arjun.tab.run('location.pathname')).toMatch(/^\/memories\//)
  expect(await arjun.isThere('thing.circle')).toBe(true)
  expect(await text()).not.toContain('Nothing is in it')
  await told('Arjun', 'has kept it, and could share it from here')
  const kept = must(await call('seeMemories', { private: true })).items
  expect(kept).toMatchObject([{ title: 'The mango summer', happened: { year: 1974, month: 6 }, circles: [] }])

  await arjun.open(`${origin}/me/timeline`)
  await arjun.taps('timeline.find')
  await arjun.types('timeline.year', '1974')
  await told('Arjun', 'looks for a year')
  await arjun.taps('timeline.go')
  await expect.poll(() => arjun.says('timeline.found'), { timeout: 10_000 }).toContain('1974')
  expect(await text()).toContain('The mango summer')
  expect(await text()).not.toContain('married')
  expect(await whose()).toEqual(['Only you have this'])
  await told('Arjun', 'has found it')

  await arjun.taps('timeline.find')
  await arjun.tab.run(chooses('timeline.month', '7'))
  await arjun.taps('timeline.go')
  await expect.poll(text, { timeout: 10_000 }).toContain('Nothing has a date in it')
  await told('Arjun', 'finds nothing in July')
  await arjun.taps('timeline.all')
  await expect.poll(async () => (await whose()).length, { timeout: 10_000 }).toBe(4)

  await arjun.holds(360, 640)
  await arjun.needsLetters(24)
  await arjun.taps('timeline.find')
  await arjun.sees('timeline.year')
  expect(await arjun.tab.run('document.documentElement.scrollWidth')).toBe(360)
  await told('Arjun', 'needs large letters')
  await arjun.sees('timeline.who')
  await told('Arjun', 'reads a card in large letters')
}, 120_000)
