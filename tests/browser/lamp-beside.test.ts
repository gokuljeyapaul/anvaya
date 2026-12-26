import { expect, it, vi } from 'vitest'
import { arjunStartsACircle, must } from '../support/people'
import { createPost } from '../support/timelines'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

// Only this design has a layout of its own where there is room for two pages.
vi.hoisted(() => {
  globalThis.process.env.DESIGN = 'web-lamp'
})

const played = playsWithTwoPhones('beside')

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
