import { errorBody } from '@anvaya/shared'
import { expect, it } from 'vitest'
import { createChild, shelves } from '../support/children'
import { arjunStartsACircle, must } from '../support/people'
import { asksAnswersListens } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('ready')

/** There before the page is. As long as `ready` isn't set, whatever asks for this sound hears that it isn't cleaned yet. */
const notReady = (story: string) => `{
  const real = window.fetch
  window.fetch = (...asked) => {
    const { pathname } = new URL(asked[0].url ?? asked[0], location.href)
    const isAsked = pathname.endsWith('/previews') || pathname.includes(${JSON.stringify(story)})
    if (window.ready || !isAsked) return real(...asked)
    return Promise.resolve(Response.json(${JSON.stringify(errorBody('still_working'))}, { status: 409 }))
  }
}`

it('Arjun and his child wait calmly for a sound that is being made ready, and it opens by itself', async () => {
  const { origin, local, arjun, other: appa, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  const child = must(await createChild(call, circle))
  await asksAnswersListens({ origin, arjun, appa, told: () => Promise.resolve() })
  const [thread] = must(await call('seeThreads', { circleId: circle.id })).items
  if (!thread) throw new Error('The question never arrived')
  const story = must(await call('seeThread', { threadId: thread.id })).turns.find(({ kind }) => kind === 'story')
  if (!story) throw new Error('Appa told nothing')
  await arjun.tab.ask('Page.enable')
  await arjun.tab.ask('Page.addScriptToEvaluateOnNewDocument', { source: notReady(story.id) })
  const says = (words: string) =>
    expect.poll(() => arjun.tab.run('document.body.innerText'), { timeout: 20_000 }).toContain(words)
  const isReady = () => arjun.tab.run('window.ready = true')

  await arjun.open(`${origin}/threads/${thread.id}`)
  await arjun.taps('listen.play')
  await says('It plays by itself in a moment')
  await told('Arjun', 'waits for the sound')
  await isReady()
  await expect.poll(() => arjun.tab.run('document.body.innerText'), { timeout: 20_000 }).not.toContain('made ready')

  await arjun.open(`${origin}/children/${child.id}/stories/${story.id}`)
  await arjun.types('shelf.title', 'The tooth tree')
  await arjun.taps('shelf.look')
  await says('Its sound is being made ready')
  await told('Arjun', 'waits to hear it before his child does')
  await isReady()
  await arjun.sees('shelf.play')

  await shelves(call, child.id, story.id)
  await arjun.open(`${origin}/children/${child.id}`)
  await arjun.taps('child.hand-over')
  await arjun.taps('view.open')
  await arjun.taps('view.story')
  await says('It opens by itself in a moment')
  expect(await arjun.tab.run('document.body.innerText')).not.toContain("didn't open")
  await told('Arjun', 'gives it to Kuttima, whose story opens in a moment')
  await isReady()
  await arjun.sees('view.play')
}, 240_000)
