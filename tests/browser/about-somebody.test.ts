import { expect, it } from 'vitest'
import { ARJUN, arjunStartsACircle, must } from '../support/people'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('me')

const chooses = (step: string, value: string) => `(() => {
  const field = document.querySelector('[data-step="${step}"]')
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, '${value}')
  field.dispatchEvent(new Event('change', { bubbles: true }))
})()`

it('Arjun says where he lives, answers about AI, gets a passkey, and signs out', async () => {
  const { origin, local, arjun, told } = played()
  const { arjun: call } = await arjunStartsACircle(local)
  await signsIn({ origin, arjun })
  await told('Arjun', 'has himself in the corner')
  await arjun.taps('me.open')
  await arjun.types('me.city', 'Berlin')
  // Nobody guesses where he lives.
  expect(await arjun.tab.run(`document.querySelector('[data-step="me.country"]').value`)).toBe('')
  await arjun.taps('me.save')
  await expect.poll(() => arjun.tab.run('document.body.innerText')).toContain('both the city and its country')
  await arjun.tab.run(chooses('me.country', 'DE'))
  await told('Arjun', 'says where he lives')
  await arjun.taps('me.save')
  await expect.poll(() => arjun.says('me.saved')).toBe('Saved.')
  expect(must(await call('seeProfile', {}))).toMatchObject({ city: { name: 'Berlin', country: 'DE' }, name: 'Arjun' })
  await arjun.taps('me.ai-no')
  await expect.poll(async () => must(await call('seeConsents', {})).items).toMatchObject([{ granted: false }])
  await arjun.sees('me.sign-out')
  await told('Arjun', 'says no to AI')
  await arjun.sees('help.need')

  await arjun.tab.addPhone()
  await arjun.taps('me.ways-in')
  await arjun.sees('ways-in.add-passkey')
  await told('Arjun', 'sees how he signs in')
  await arjun.taps('ways-in.add-passkey')
  await arjun.types('ways-in.proof', 'not-his-password')
  await arjun.taps('ways-in.save')
  await expect.poll(() => arjun.tab.run('document.body.innerText')).toContain("That didn't fit")
  await told('Arjun', 'types a wrong password')
  await arjun.tab.run(`(() => { document.querySelector('[data-step="ways-in.proof"]').select() })()`)
  await arjun.tab.ask('Input.insertText', { text: ARJUN.password })
  await arjun.taps('ways-in.save')
  await arjun.sees('ways-in.passkey')
  await arjun.tab.run('window.scrollTo(0, 0)')
  await told('Arjun', 'has a passkey')
  await arjun.taps('ways-in.new-password')
  await arjun.types('ways-in.password', 'mango-pickle-1974')
  await arjun.types('ways-in.proof', ARJUN.password)
  await told('Arjun', 'chooses a new password')
  await arjun.taps('ways-in.save')
  await expect.poll(() => arjun.says('ways-in.done')).toContain('saved')

  await arjun.holds(360, 640)
  await arjun.open(`${origin}/me`)
  await arjun.needsLetters(24)
  await arjun.sees('me.ways-in')
  expect(await arjun.tab.run('document.documentElement.scrollWidth')).toBe(360)
  await told('Arjun', 'needs large letters')
  await arjun.needsLetters(16)
  await arjun.taps('me.sign-out')
  await arjun.taps('sign-in.with-passkey')
  await arjun.sees('home.ask')
  await arjun.tab.removePhones()
}, 180_000)
