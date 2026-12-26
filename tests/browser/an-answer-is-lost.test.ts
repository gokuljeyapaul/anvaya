import { expect, it } from 'vitest'
import { arjunStartsACircle } from '../support/people'
import { seesIn } from '../support/timelines'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('lost')

/** There before the page is. With `window.loses`, what is posted arrives, and the phone never hears of it. */
const MAY_LOSE = `{
  const real = window.fetch
  window.fetch = async (...asked) => {
    const { url, method } = new Request(...asked.map((one) => (typeof one === 'string' ? new URL(one, location.href) : one)))
    const answer = await real(...asked)
    if (!window.loses || method !== 'POST' || !new URL(url).pathname.endsWith('/posts')) return answer
    window.wasPosted = true
    if (window.loses === 'at once') throw new TypeError('Lost')
    return new Promise(() => {})
  }
}`

it('Arjun shares something once, whatever happens to the answer', async () => {
  const { origin, local, arjun, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  await arjun.tab.ask('Page.enable')
  await arjun.tab.ask('Page.addScriptToEvaluateOnNewDocument', { source: MAY_LOSE })
  await signsIn({ origin, arjun })
  const writes = async (words: string) => {
    await arjun.open(`${origin}/post?circle=${circle.id}`)
    await arjun.taps('post.way-write')
    await arjun.types('post.words', words)
  }
  const wasPosted = () => arjun.tab.run('window.wasPosted === true')
  const address = () => arjun.tab.run('window.location.pathname')

  await writes('The mango tree')
  await arjun.tab.run(`window.loses = 'at once'`)
  await arjun.taps('post.send')
  await expect.poll(wasPosted, { timeout: 10_000 }).toBe(true)
  await arjun.sees('post.send')
  await told('Arjun', 'hears nothing back')
  await arjun.tab.run('window.loses = null')
  await arjun.types('post.words', 'The mango tree, and the well')
  await arjun.taps('post.send')
  await arjun.sees('sent.see')
  // It could only get the same answer.
  expect(await arjun.isThere('post.send')).toBe(false)
  await told('Arjun', 'learns that it was sent already')
  await arjun.taps('sent.see')
  await arjun.sees('circle.card')
  expect(await address()).toBe(`/circles/${circle.id}`)

  await writes('The bus to Madurai')
  await arjun.tab.run(`window.loses = 'for ever'`)
  await arjun.taps('post.send')
  await expect.poll(wasPosted, { timeout: 10_000 }).toBe(true)
  await arjun.open(`${origin}/post?circle=${circle.id}`)
  await arjun.sees('circle.card')
  await told('Arjun', 'comes back and finds it in the circle')
  expect(await address()).toBe(`/circles/${circle.id}`)
  // Only that once. The next time there is something new to write.
  await arjun.open(`${origin}/post?circle=${circle.id}`)
  await arjun.sees('post.way-write')
  expect(await address()).toBe('/post')
  expect(await seesIn(call, circle)).toEqual(['The bus to Madurai', 'The mango tree'])
}, 180_000)
