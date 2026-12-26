import { expect, it } from 'vitest'
import { asks } from '../support/gatherings'
import { must, PAATI_LOGIN } from '../support/people'
import { writes } from '../support/timelines'
import { arjunAndPaati } from './support/family'
import { playsWithTwoPhones } from './support/two-phones'
import type { Played } from './support/two-phones'

const played = playsWithTwoPhones('without-a-connection')
type Phone = Played['arjun']

const AS_FAST = { latency: 0, downloadThroughput: -1, uploadThroughput: -1 }

const text = async ({ tab }: Phone) => String(await tab.run('document.body.innerText'))
async function loses({ tab }: Phone) {
  await tab.ask('Network.enable')
  await tab.ask('Network.emulateNetworkConditions', {
    ...{ offline: true, ...AS_FAST },
  })
}
const finds = ({ tab }: Phone) =>
  tab.ask('Network.emulateNetworkConditions', {
    ...{ offline: false, ...AS_FAST },
  })
/** What others shared is covered after a minute. */
const isCovered = (phone: Phone) => expect.poll(() => text(phone), { timeout: 100_000 }).toContain('No connection')
const isBack = (phone: Phone, step: string) =>
  expect.poll(() => phone.isThere(step), { timeout: 90_000, interval: 500 }).toBe(true)

const chooses = (step: string, value: string) => `(() => {
  const field = document.querySelector('[data-step="${step}"]')
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, '${value}')
  field.dispatchEvent(new Event('change', { bubbles: true }))
})()`

it('nothing that somebody types or records goes while there is no connection for longer than a minute', async () => {
  const { origin, arjun, other: paati, told } = played()
  const { call, circle } = await arjunAndPaati(played())
  const { members } = must(await call('seeCircle', { circleId: circle.id }))
  const kamala = members.find(({ joined, name }) => joined && name !== 'Arjun')
  if (!kamala) throw new Error('She has joined')
  const { thread } = must(await asks(call, circle, kamala, 'Where did you two meet?'))
  const post = await writes(call, 'The mango tree', [circle])

  // He looks for a year on his timeline, and she is telling her story.
  await arjun.open(`${origin}/me/timeline`)
  await arjun.taps('timeline.find')
  await arjun.types('timeline.year', '1974')
  await paati.open(`${origin}/threads/${thread.id}/tell`)
  await paati.taps('answer.record')
  await paati.sees('answer.stop')
  await Promise.all([loses(arjun), loses(paati)])
  await isCovered(arjun)
  expect(await arjun.isThere('timeline.year')).toBe(false)
  await told('Arjun', 'has no connection for a minute')
  expect(await paati.isThere('answer.stop')).toBe(true)
  await told('Kamala', 'goes on telling')
  await paati.taps('answer.stop')
  await paati.sees('answer.play-back')
  await Promise.all([finds(arjun), finds(paati)])
  await isBack(arjun, 'timeline.year')
  expect(await arjun.reads('timeline.year')).toBe('1974')
  await told('Arjun', 'finds the year still there')
  await paati.taps('answer.ai-yes')
  await paati.taps('answer.send')
  await paati.sees('answer.thanks')

  // He changes a post, and she says in her own words who she is.
  await arjun.open(`${origin}/posts/${post}`)
  await arjun.taps('thing.change')
  await arjun.types('thing.new-words', ' again')
  await paati.open(`${origin}/circles/${circle.id}/who`)
  await paati.sees('tag.what')
  await paati.tab.run(chooses('tag.what', 'own'))
  await paati.types('tag.words', 'The one with the coffee')
  await Promise.all([loses(arjun), loses(paati)])
  await isCovered(paati)
  await told('Kamala', 'has no connection for a minute')
  expect(await arjun.reads('thing.new-words')).toContain(' again')
  await Promise.all([finds(arjun), finds(paati)])
  await isBack(paati, 'tag.words')
  expect(await paati.reads('tag.words')).toBe('The one with the coffee')
  await told('Kamala', 'finds her words still there')
  await paati.taps('tag.save')
  await paati.sees('tag.saved')
  expect(await paati.isThere('tag.words')).toBe(false)
  await arjun.taps('thing.save')
  await arjun.sees('thing.change')
  expect(await arjun.says('thing.words')).toContain(' again')
}, 420_000)

it('what he was changing is there again after he had to sign in anew, and not for Kamala', async () => {
  const { origin, local, arjun, told } = played()
  const call = local.browser()
  const login = { email: 'arjun@example.com', password: 'murukku-1996' }
  must(await call('signIn', login))
  const [circle] = must(await call('seeCircles', {})).items
  if (!circle) throw new Error('He has a circle')
  const post = await writes(call, 'Rain at last', [circle])
  await arjun.open(`${origin}/posts/${post}`)
  await arjun.taps('thing.change')
  await arjun.types('thing.new-words', ' in Berlin')
  // From another phone of his.
  must(await call('signOutOthers', {}))
  await arjun.sees('sign-in.email')
  await told('Arjun', 'is signed out while he types')
  await arjun.types('sign-in.email', login.email)
  await arjun.types('sign-in.password', login.password)
  await arjun.taps('sign-in.go')
  await arjun.sees('thing.new-words')
  expect(await arjun.reads('thing.new-words')).toContain(' in Berlin')
  await told('Arjun', 'finds his words again')

  must(await call('signOutOthers', {}))
  await arjun.sees('sign-in.email')
  await arjun.types('sign-in.email', PAATI_LOGIN.email)
  await arjun.types('sign-in.password', PAATI_LOGIN.password)
  await arjun.taps('sign-in.go')
  await arjun.sees('thing.words')
  expect(await text(arjun)).not.toContain(' in Berlin')
}, 120_000)
