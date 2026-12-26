import { expect, it } from 'vitest'
import { linkTokenIn } from '../support/browser'
import { createChild } from '../support/children'
import { joins } from '../support/invitations'
import { arjunStartsACircle, must, PAATI, PAATI_LOGIN } from '../support/people'
import { createPost, writes } from '../support/timelines'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('calm')

/** No screen lets anybody choose a child yet, so what this page sends is for one. */
const isForAChild = (childId: string) => `(() => {
  const real = window.fetch
  window.fetch = (url, how) => {
    const isOne = how?.method === 'POST' && /\\/(posts|threads)$/.test(String(url))
    const body = isOne && JSON.stringify({ ...JSON.parse(how.body), forChildId: '${childId}' })
    return real(url, isOne ? { ...how, body } : how)
  }
})()`

it('Arjun is told who will see it, can stop it before it opens, and what he takes back goes from an open screen', async () => {
  const { origin, local, arjun, other: paati, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  const invites = async (who: object, login: { email: string; password: string }) => {
    const invited = await call('invite', {
      circleId: circle.id,
      who: { kind: 'new', language: 'ta-IN', ...who },
    } as never)
    return joins(local.browser(), linkTokenIn(must(invited).linkUrl ?? ''), login)
  }
  must(await invites(PAATI, PAATI_LOGIN))
  const opened = await writes(call, 'The mango tree is in flower', [circle])
  const { id: secret } = must(
    await createPost(call, { text: 'I miss the sea', mediaIds: [], happened: null, circleIds: [] }),
  )
  const child = must(await createChild(call, circle))
  await signsIn({ origin, arjun })

  await arjun.open(`${origin}/posts/${secret}`)
  await arjun.taps('thing.circle')
  await arjun.sees('calm.warning')
  const warning = await arjun.says('calm.warning')
  for (const part of ['Share this with', 'Paati will see it', 'once they join: Appa', 'It opens at', 'you can stop it'])
    expect(warning).toContain(part)
  await told('Arjun', 'is told who will see it')
  await arjun.taps('calm.not')
  expect(await arjun.isThere('calm.opens')).toBe(false)

  // Somebody joins while he reads who will see it.
  await arjun.taps('thing.circle')
  await arjun.sees('calm.share')
  must(await invites({ name: 'Lakshmi', callName: 'Amma' }, { email: 'amma@example.com', password: 'jasmine-1996' }))
  await arjun.taps('calm.share')
  await expect.poll(() => arjun.says('calm.warning'), { timeout: 10_000 }).toContain('Amma')
  await told('Arjun', 'is asked anew because somebody joined')
  await arjun.taps('calm.share')
  await arjun.sees('calm.opens')
  expect(await arjun.says('calm.opens')).toMatch(/Opens at \d/)
  await told('Arjun', 'sees when it opens')
  await arjun.holds(360, 640)
  await arjun.needsLetters(24)
  expect(await arjun.tab.run('document.documentElement.scrollWidth')).toBe(360)
  await arjun.sees('calm.stop')
  await told('Arjun', 'needs large letters')
  await arjun.needsLetters(16)
  await arjun.holds(390, 844)
  await arjun.taps('calm.stop')
  await arjun.sees('calm.stopped')
  expect(await arjun.says('calm.stopped')).toContain('Nobody there saw it')
  await told('Arjun', 'has stopped it')

  await paati.open(`${origin}/`)
  await paati.types('sign-in.email', PAATI_LOGIN.email)
  await paati.types('sign-in.password', PAATI_LOGIN.password)
  await paati.taps('sign-in.go')
  await paati.sees('home.ask')
  await paati.open(`${origin}/posts/${opened}`)
  await expect.poll(() => paati.tab.run('document.body.innerText'), { timeout: 10_000 }).toContain('mango tree')
  await arjun.open(`${origin}/posts/${opened}`)
  await arjun.taps('thing.circle')
  await arjun.sees('calm.take-out')
  await told('Arjun', 'is asked before it goes for everybody')
  await arjun.taps('calm.take-out')
  await arjun.sees('calm.stopped')
  expect(await arjun.says('calm.stopped')).toContain('gone for everybody')
  await told('Arjun', 'has taken it back')
  await paati.sees('calm.gone')
  expect(await paati.tab.run('document.body.innerText')).not.toContain('mango tree')
  await told('Kamala', 'sees that it is gone')

  await arjun.tab.ask('Page.enable')
  await arjun.tab.ask('Page.addScriptToEvaluateOnNewDocument', { source: isForAChild(child.id) })
  await arjun.open(`${origin}/post?circle=${circle.id}`)
  await arjun.taps('post.way-write')
  await arjun.types('post.words', 'Her first tooth')
  await arjun.taps('post.send')
  if (await arjun.isThere('post.agree')) await arjun.taps('post.agree')
  await arjun.sees('calm.stop')
  await told('Arjun', 'has shared something for a child')
  await arjun.taps('calm.stop')
  await arjun.sees('calm.stopped')
  expect(await arjun.says('calm.stopped')).toContain('Nobody saw it')
  expect(await arjun.tab.run('document.querySelector("h1").innerText')).toBe('Only you see it for now')
  await told('Arjun', 'has stopped it right after sending')
  await arjun.sees('post.back')

  await arjun.open(`${origin}/ask?circle=${circle.id}`)
  await arjun.taps('ask.who')
  await arjun.taps('ask.write')
  await arjun.types('ask.question', 'What did you play when you were small?')
  await arjun.taps('ask.send')
  await arjun.sees('calm.opens')
  expect(await arjun.tab.run('document.querySelector("h1").innerText')).toBe('It opens soon')
  await told('Arjun', 'has asked something for a child')
  const [thread] = must(await call('seeThreads', { circleId: circle.id })).items
  await arjun.open(`${origin}/threads/${thread?.id ?? ''}`)
  await arjun.sees('calm.opens')
  expect(await arjun.isThere('gathering.waiting-for')).toBe(false)
  await told('Arjun', 'sees the question before it opens')
  await arjun.taps('calm.stop')
  await arjun.sees('calm.stopped')
  await told('Arjun', 'has stopped the question')
}, 240_000)
