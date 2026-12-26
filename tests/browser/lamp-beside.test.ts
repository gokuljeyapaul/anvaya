import { expect, it, vi } from 'vitest'
import { appaIn, arjunStartsACircle, ask, must } from '../support/people'
import { createPost, writes } from '../support/timelines'
import { signsIn, talks } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

// Only this design has a layout of its own where there is room for two pages.
vi.hoisted(() => {
  globalThis.process.env.DESIGN = 'web-lamp'
})

const played = playsWithTwoPhones('beside')
const LOGIN = { email: 'arjun@example.com', password: 'murukku-1996' }

const isOffline = (offline: boolean) => ({ offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })

it('on a laptop, the lamp design keeps the timeline beside what was opened from it, and an address of its own for each', async () => {
  const { origin, local, arjun, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  for (const text of ['The well behind the house', 'The mango tree'])
    must(await createPost(call, { circleIds: [circle.id], text }))
  await signsIn({ origin, arjun })
  await arjun.holds(1280, 800)
  await arjun.open(`${origin}/circles/${circle.id}`)
  await arjun.taps('circle.card')
  await arjun.sees('thing.words')
  expect(await arjun.says('thing.words')).toBe('The mango tree')
  expect(await arjun.isThere('circle.card')).toBe(true)
  const where = () => arjun.tab.run('location.pathname')
  expect(await where()).toMatch(/^\/posts\//)
  await told('Arjun', 'reads one beside the others')

  // Whatever is opened next takes its place, and going back leads to the circle.
  await arjun.tab.run(`document.querySelectorAll('[data-step="circle.card"]')[1].click()`)
  await expect.poll(() => arjun.says('thing.words')).toBe('The well behind the house')
  await arjun.tab.run('history.back()')
  await expect.poll(() => arjun.says('thing.words')).toBe('The mango tree')

  // Nothing says where somebody came from who only has the address. So they see it alone.
  await arjun.tab.run('location.reload()')
  await expect.poll(() => arjun.isThere('circle.card'), { timeout: 10_000 }).toBe(false)
  await arjun.sees('thing.words')

  // On a phone there is one page at a time. Whoever turns a tablet keeps the page, and what was typed or said there.
  await arjun.open(`${origin}/circles/${circle.id}`)
  await arjun.taps('circle.card')
  await arjun.sees('thing.words')
  await arjun.tab.run(`document.querySelector('[data-step="thing.words"]').wasHereBefore = true`)
  await arjun.holds(390, 844)
  const height = (step: string) =>
    arjun.tab.run(`document.querySelector('[data-step="${step}"]')?.getBoundingClientRect().height ?? 0`)
  await expect.poll(() => height('circle.card')).toBe(0)
  expect(await height('thing.words')).toBeGreaterThan(0)
  expect(await arjun.tab.run(`document.querySelector('[data-step="thing.words"]').wasHereBefore`)).toBe(true)
}, 180_000)

it('on a laptop, what he types in his post stays when the circle beside it is covered, and when he is signed out', async () => {
  const { origin, local, arjun, told } = played()
  const call = local.browser()
  must(await call('signIn', LOGIN))
  const [circle] = must(await call('seeCircles', {})).items
  if (!circle) throw new Error('He has a circle')
  await writes(call, 'Rain at last', [circle])
  await arjun.holds(1280, 800)
  await arjun.open(`${origin}/circles/${circle.id}`)
  await arjun.taps('circle.card')
  await arjun.taps('thing.change')
  await arjun.types('thing.new-words', ' in Berlin')
  const reads = () => arjun.reads('thing.new-words')

  await arjun.tab.ask('Network.enable')
  await arjun.tab.ask('Network.emulateNetworkConditions', isOffline(true))
  await expect.poll(() => arjun.isThere('circle.card'), { timeout: 100_000 }).toBe(false)
  await told('Arjun', 'has no connection for a minute')
  expect(await arjun.isThere('thing.new-words')).toBe(true)
  expect(await reads()).toContain(' in Berlin')
  await arjun.tab.ask('Network.emulateNetworkConditions', isOffline(false))
  await expect.poll(() => arjun.isThere('circle.card'), { timeout: 90_000, interval: 500 }).toBe(true)
  expect(await reads()).toContain(' in Berlin')

  // From another phone of his. Whichever side asks him, both are there again once he is in.
  must(await call('signOutOthers', {}))
  await arjun.sees('sign-in.email')
  await expect.poll(() => arjun.isThere('circle.card'), { timeout: 60_000 }).toBe(false)
  await expect.poll(() => arjun.isThere('thing.new-words'), { timeout: 60_000 }).toBe(false)
  await told('Arjun', 'is asked to sign in, once')
  const asked = `[...document.querySelectorAll('[data-step="sign-in.email"]')].filter((one) => one.checkVisibility()).length`
  expect(await arjun.tab.run(asked)).toBe(1)
  await arjun.types('sign-in.email', LOGIN.email)
  await arjun.types('sign-in.password', LOGIN.password)
  await arjun.taps('sign-in.go')
  await arjun.sees('circle.card')
  await arjun.sees('thing.new-words')
  expect(await reads()).toContain(' in Berlin')
}, 420_000)

it('on the page of a private link our name leads nowhere, so nobody loses what they are telling', async () => {
  const { local, other: appa, told } = played()
  const call = local.browser()
  must(await call('signIn', LOGIN))
  const [circle] = must(await call('seeCircles', {})).items
  if (!circle) throw new Error('He has a circle')
  const question = { kind: 'text', text: 'Where did you two meet?' } as const
  const asked = await ask(call, { circleId: circle.id, tellerId: appaIn(circle), question, withoutJoining: true })
  await appa.open(must(asked).linkUrl)
  await appa.taps('answer.open')
  await appa.taps('answer.record')
  await appa.sees('answer.stop')
  const wasTapped = await appa.tab.run(`(() => {
    const name = [...document.querySelectorAll('header *')].filter((one) => one.textContent === 'Anvaya').pop()
    name?.click()
    return name !== undefined
  })()`)
  expect(wasTapped).toBe(true)
  await told('Appa', 'taps our name while he is telling')
  await talks()
  expect(await appa.tab.run('location.pathname')).toBe('/answer')
  await appa.taps('answer.stop')
  await appa.sees('answer.play-back')
}, 120_000)
