import { expect, it } from 'vitest'
import { createKeptTyping } from '../../web/src/flows/kept-typing'
import { createOverheard } from '../../web/src/flows/overheard'
import { no, scripted, yes } from '../support/flows'

const who = (id: string) => yes({ id, name: id, language: 'en-IN' })

/** Arjun has typed a day to look for, on his timeline. */
async function typed() {
  let address = '/me/timeline'
  const backend = scripted({ seeProfile: who('arjun'), signOut: yes({ done: true }) })
  const overheard = createOverheard()
  const kept = createKeptTyping({ address: () => address, overheard })
  const call = overheard.listenIn(backend.call)
  await call('seeProfile', {})
  kept.keep('year', '1974')
  const goes = (to: string) => {
    address = to
  }
  return { kept, call, backend, goes }
}

it('gives back what was typed when a page comes back, and only under its name', async () => {
  const { kept } = await typed()
  expect(kept.of('year', '')).toBe('1974')
  expect(kept.of('month', 'none')).toBe('none')
  kept.keep('year', '')
  expect(kept.of('year', '1968')).toBe('')
})

it('forgets it once they go somewhere else', async () => {
  const { kept, goes } = await typed()
  goes('/me')
  expect(kept.of('year', '')).toBe('')
  goes('/me/timeline')
  expect(kept.of('year', '')).toBe('')
})

it('is there after signing in again, and not for somebody else', async () => {
  const { kept, call, backend } = await typed()
  backend.answers.seeProfile = no('sign_in_required')
  await call('seeProfile', {})
  backend.answers.seeProfile = who('arjun')
  await call('seeProfile', {})
  expect(kept.of('year', '')).toBe('1974')
  backend.answers.seeProfile = who('meera')
  await call('seeProfile', {})
  expect(kept.of('year', '')).toBe('')
})

it('is gone once they have signed out', async () => {
  const { kept, call } = await typed()
  await call('signOut', {})
  expect(kept.of('year', '')).toBe('')
})
