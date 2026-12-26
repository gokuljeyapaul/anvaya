import { expect, it } from 'vitest'
import { linkTokenIn } from '../support/browser'
import { addSide, asks, says } from '../support/gatherings'
import { joins } from '../support/invitations'
import { arjunStartsACircle, must, PAATI, PAATI_LOGIN } from '../support/people'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('gathering')

/** The local stand-in never gives a hint, so Arjun's pages get one. */
const GETS_A_HINT = `(() => {
  const real = window.fetch
  window.fetch = (...what) => {
    const url = what[0] instanceof Request ? what[0].url : String(what[0])
    return url.includes('/sides/hint') ? Promise.resolve(Response.json({ soundsLikeItsOwn: true })) : real(...what)
  }
})()`

it('Paati tells, Arjun adds his side and asks further, and somebody else can be asked instead', async () => {
  const { origin, local, arjun, other: paati, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  const invited = async (who: { name: string; callName: string }, login: { email: string; password: string }) => {
    const { linkUrl } = must(
      await call('invite', {
        circleId: circle.id,
        who: { kind: 'new', language: 'ta-IN', ...who },
      }),
    )
    const browser = local.browser()
    return {
      call: browser,
      id: must(await joins(browser, linkTokenIn(linkUrl ?? ''), login)).id,
    }
  }
  const kamala = await invited(PAATI, PAATI_LOGIN)
  const lakshmi = await invited(
    { name: 'Lakshmi', callName: 'Amma' },
    { email: 'amma@example.com', password: 'jasmine-1996' },
  )
  const { thread } = must(await asks(call, circle, kamala, 'Where did you two meet?'))
  const width = () => arjun.tab.run('document.documentElement.scrollWidth')

  await paati.open(`${origin}/`)
  await paati.types('sign-in.email', PAATI_LOGIN.email)
  await paati.types('sign-in.password', PAATI_LOGIN.password)
  await paati.taps('sign-in.go')
  await paati.sees('home.new-question')
  await paati.open(`${origin}/threads/${thread.id}`)
  await paati.sees('listen.tell')
  expect(await paati.says('gathering.waits')).toContain('Arjun is waiting for you')
  await told('Kamala', 'sees that Arjun waits')

  await signsIn({ origin, arjun })
  await arjun.open(`${origin}/threads/${thread.id}`)
  await arjun.sees('gathering.waiting-for')
  expect(await arjun.isThere('gathering.add-side')).toBe(false)
  await told('Arjun', 'waits for Paati')
  await arjun.taps('gathering.somebody-else')
  await arjun.taps('ask.who')
  await told('Arjun', 'chooses somebody else')
  await arjun.taps('ask.send')
  await expect
    .poll(async () => must(await call('seeGathering', { threadId: thread.id })).waitingFor[0]?.teller.name, {
      timeout: 10_000,
    })
    .toBe('Lakshmi')
  await paati.open(`${origin}/threads/${thread.id}`)
  await paati.sees('listen.tell')
  expect(await paati.isThere('gathering.waits')).toBe(false)

  const story = await says(kamala.call, thread.id, 'At the bus stop, in the rain. He had no umbrella.')
  await arjun.tab.ask('Page.enable')
  await arjun.tab.ask('Page.addScriptToEvaluateOnNewDocument', { source: GETS_A_HINT })
  await arjun.open(`${origin}/threads/${thread.id}`)
  await arjun.taps('listen.yes-its-them')
  await arjun.sees('gathering.add-side')
  must(await addSide(lakshmi.call, story.threadId, 'She told me about that umbrella every June.'))

  await arjun.open(`${origin}/circles/${circle.id}`)
  await arjun.sees('circle.card')
  // Paati told the story, and Amma only added to it.
  expect(await arjun.says('circle.card')).toContain('Amma added to it · One side added')
  await told('Arjun', 'sees that Amma added to it')
  await arjun.open(`${origin}/threads/${thread.id}`)
  await arjun.taps('gathering.add-side')
  await arjun.sees('side.record')
  await told('Arjun', 'can say his side')
  await arjun.taps('side.write')
  await arjun.types('side.words', 'I still have that umbrella.')
  await arjun.taps('side.send')
  await arjun.sees('side.its-own')
  await told('Arjun', 'gets a hint')
  await arjun.taps('side.here')
  if (await arjun.isThere('side.agree')) await arjun.taps('side.agree')
  await arjun.sees('side.done')
  expect(await arjun.tab.run('document.body.innerText')).toContain('I still have that umbrella.')
  await told('Arjun', 'has added his side')

  await arjun.open(`${origin}/threads/${thread.id}`)
  await arjun.sees('gathering.side')
  await arjun.tab.run('window.scrollTo(0, 0)')
  const page = String(await arjun.tab.run('document.body.innerText'))
  expect(page.split('Where did you two meet?')).toHaveLength(2)
  expect(page).toContain('Also waiting for Amma')
  expect(page).not.toContain('In their own voice')
  await told('Arjun', 'sees the story')
  await arjun.sees('gathering.leave')
  await told('Arjun', 'sees the sides')
  await arjun.sees('gathering.new-story')
  await told('Arjun', 'sees what can come next')
  await arjun.holds(360, 640)
  await arjun.needsLetters(24)
  expect(await width()).toBe(360)
  await told('Arjun', 'needs large letters')
  await arjun.holds(390, 844)

  await arjun.open(`${origin}/circles/${circle.id}`)
  await arjun.sees('circle.card')
  await told('Arjun', 'sees one card for all of it')
  const cards = await arjun.tab.run(`document.querySelectorAll('[data-step="circle.card"]').length`)
  expect(cards).toBe(1)

  await arjun.taps('circle.card')
  await arjun.taps('listen.ask-next')
  await arjun.taps('ask.write')
  await arjun.types('ask.question', 'Who paid for the bus?')
  await arjun.taps('ask.send')
  await expect
    .poll(async () => must(await call('seeGathering', { threadId: thread.id })).threads.length, { timeout: 10_000 })
    .toBe(5)

  // A side can become a story of its own, and then it is somewhere else.
  await arjun.open(`${origin}/threads/${thread.id}`)
  await arjun.taps('gathering.leave')
  await arjun.sees('gathering.link')
  await told('Arjun', 'made a side its own story')
  expect(must(await call('seeGathering', { threadId: thread.id })).ledTo).toHaveLength(1)
}, 180_000)
