import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import cities from '../../api/src/core/cities/cities.json'
import { countriesIn } from '../../web/src/flows/countries'
import { createProfile } from '../../web/src/flows/profile'
import { createWaysIn } from '../../web/src/flows/ways-in'
import type { Passkeys } from '../../web/src/flows/passkeys'
import { no, NO_PASSKEYS, scripted, yes } from '../support/flows'

const CHENNAI = { name: 'Chennai', country: 'IN' }
const ME = {
  ...{ id: 'arjun', name: 'Arjun', language: 'en-IN', joined: true },
  ...{ city: CHENNAI, timeZone: 'Asia/Kolkata', pictureId: 'face' },
}
const list = (items: unknown[]) => yes({ items, next: null })

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('what somebody says about themselves', () => {
  async function open(answers = {}) {
    const backend = scripted({ seeProfile: yes(ME), seeConsents: list([]), ...answers })
    const flow = createProfile(backend.call)
    await flow.open()
    const sent = (what = 'updateProfile') => backend.asked.findLast(({ name }) => name === what)?.input
    return { backend, flow, sent }
  }

  it('changes only what they changed, and lets a new city say what time it is there', async () => {
    const { flow, sent } = await open({ updateProfile: yes({ ...ME, name: 'Arjun R' }) })
    expect(flow.now()).toMatchObject({ show: 'profile', me: ME, aiAllowed: null, doing: 'nothing', trouble: null })
    await flow.save({ name: ' Arjun R ', language: 'ta-IN', cityName: 'Chennai', country: 'IN' })
    const kept = { name: 'Arjun R', language: 'ta-IN', city: CHENNAI, pictureId: 'face' }
    expect(sent()).toEqual({ ...kept, timeZone: 'Asia/Kolkata' })
    expect(flow.now()).toMatchObject({ show: 'profile', doing: 'saved' })

    await flow.save({ name: 'Arjun R', language: 'ta-IN', cityName: ' Berlin ', country: 'DE' })
    const berlin = { ...kept, city: { name: 'Berlin', country: 'DE' }, timeZone: null }
    expect(sent()).toEqual(berlin)
    await flow.save({ name: 'Arjun R', language: 'ta-IN', cityName: ' ', country: '' })
    expect(sent()).toEqual({ ...berlin, city: null })
    flow.close()
  })

  it.each([
    [{ name: ' ' }, 'name'],
    [{ country: '' }, 'city'],
    [{ cityName: '' }, 'city'],
  ])('says what is wrong with %o before it asks anybody', async (wrong, trouble) => {
    const { flow, backend } = await open()
    await flow.save({ name: 'Arjun', language: 'en-IN', cityName: 'Chennai', country: 'IN', ...wrong })
    expect(flow.now()).toMatchObject({ trouble, doing: 'nothing' })
    expect(backend.times('updateProfile')).toBe(0)
    flow.close()
  })

  it('shows by itself when a new name was checked', async () => {
    const { flow, backend } = await open({ seeProfile: yes({ ...ME, check: { status: 'checking', help: false } }) })
    backend.answers.seeProfile = yes(ME)
    await vi.advanceTimersByTimeAsync(10_000)
    const now = flow.now()
    expect(now.show === 'profile' && now.me.check).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
    flow.close()
  })

  it('keeps their answer about AI, and says so only when it was kept', async () => {
    const granted = { kind: 'ai_processing', granted: true }
    const { flow, backend, sent } = await open({ seeConsents: list([granted]), setConsent: no('offline') })
    expect(flow.now()).toMatchObject({ aiAllowed: true })
    await flow.allowAi(false)
    expect(flow.now()).toMatchObject({ aiAllowed: true, trouble: 'offline' })
    backend.answers.setConsent = yes({ done: true })
    backend.answers.seeConsents = list([{ ...granted, granted: false }])
    await flow.allowAi(false)
    expect(sent('setConsent')).toEqual({ ...granted, granted: false })
    expect(flow.now()).toMatchObject({ aiAllowed: false, trouble: null, doing: 'nothing' })
    flow.close()
  })

  it('signs out, and stays when that did not work', async () => {
    const { flow, backend } = await open({ signOut: no('offline') })
    await flow.signOut()
    expect(flow.now()).toMatchObject({ show: 'profile', trouble: 'offline' })
    backend.answers.signOut = yes({ done: true })
    await flow.signOut()
    expect(flow.now()).toEqual({ show: 'left' })
  })

  it('offers only countries that the post knows, each once, by their names', () => {
    const countries = countriesIn('en-IN')
    const codes = countries.map(({ code }) => code)
    expect(new Set(codes).size).toBe(codes.length)
    expect(codes.toSorted()).toEqual(Object.keys(cities).toSorted())
    expect(countries).toContainEqual({ code: 'IN', name: 'India' })
    expect(countries.filter(({ code, name }) => code === name)).toEqual([])
  })
})

describe('the ways to sign in', () => {
  const PHONE: Passkeys = {
    possible: () => Promise.resolve(true),
    deviceName: () => 'Android',
    create: () => Promise.resolve({ id: 'new' } as never),
    use: () => Promise.resolve({ id: 'used' } as never),
  }
  const OPTIONS = yes({ options: {} })
  const ways = (more = {}) =>
    yes({ passkeys: [], hasPassword: true, hasRecoveryCode: false, recoveryCodeMadeAt: null, ...more })
  async function open(answers = {}, phone = PHONE) {
    const backend = scripted({ seeWaysIn: ways(), startProof: OPTIONS, startPasskey: OPTIONS, ...answers })
    const flow = createWaysIn(backend.call, phone)
    await flow.open()
    return { backend, flow, names: () => backend.asked.map(({ name }) => name) }
  }

  it('adds a passkey for somebody who types their password', async () => {
    const { flow, backend } = await open({ finishPasskey: yes({ id: 'p' }) })
    expect(flow.now()).toMatchObject({ show: 'ways', canPasskey: true, provesBy: 'password' })
    backend.answers.seeWaysIn = ways({ passkeys: [{ id: 'p', name: 'Android' }] })
    await flow.addPasskey('murukku-1996')
    expect(backend.asked.slice(1, 3)).toEqual([
      { name: 'startPasskey', input: { proof: { password: 'murukku-1996' } } },
      { name: 'finishPasskey', input: { passkeyName: 'Android', passkey: { id: 'new' } } },
    ])
    expect(flow.now()).toMatchObject({ passkeys: [{ id: 'p' }], did: 'added_passkey', trouble: null })
  })

  it('takes a passkey as the proof where there is no password', async () => {
    const seeWaysIn = ways({ hasPassword: false, passkeys: [{ id: 'p' }] })
    const { flow, backend } = await open({ seeWaysIn, addPassword: yes({ recoveryCode: 'filter-coffee' }) })
    expect(flow.now()).toMatchObject({ provesBy: 'passkey' })
    await flow.savePassword({ email: ' arjun@example.com ', password: 'murukku-1996' })
    expect(backend.asked.slice(1, 3)).toEqual([
      { name: 'startProof', input: { for: 'add_password' } },
      {
        name: 'addPassword',
        input: { email: 'arjun@example.com', password: 'murukku-1996', proof: { passkey: { id: 'used' } } },
      },
    ])
    // The code is shown only now, so nothing takes it away.
    expect(flow.now()).toEqual({ show: 'recovery_code', code: 'filter-coffee' })
    await flow.writtenDown()
    expect(flow.now()).toMatchObject({ show: 'ways', did: 'saved_password' })
  })

  it.each([
    [{ password: 'short' }, 'password_too_short'],
    [{ email: 'arjun' }, 'email'],
  ])('says what is wrong with %o first', async (wrong, trouble) => {
    const { flow, names } = await open({ seeWaysIn: ways({ hasPassword: false, passkeys: [{ id: 'p' }] }) })
    await flow.savePassword({ email: 'arjun@example.com', password: 'murukku-1996', ...wrong })
    expect(flow.now()).toMatchObject({ trouble })
    expect(names()).toEqual(['seeWaysIn'])
  })

  it('gives a new code after removing a passkey ended the last one', async () => {
    const seeWaysIn = ways({ passkeys: [{ id: 'p' }], hasRecoveryCode: true })
    const { flow, backend } = await open({ seeWaysIn, removePasskey: no('last_way_in') })
    await flow.removePasskey('p' as never, 'murukku-1996')
    expect(flow.now()).toMatchObject({ trouble: 'last_way_in', did: null })
    backend.answers.removePasskey = yes({ done: true })
    backend.answers.seeWaysIn = ways()
    await flow.removePasskey('p' as never, 'murukku-1996')
    expect(flow.now()).toMatchObject({ passkeys: [], hasRecoveryCode: false, did: 'removed_passkey' })
    backend.answers.newRecoveryCode = yes({ recoveryCode: 'curry-leaf' })
    await flow.newCode('murukku-1996')
    expect(flow.now()).toEqual({ show: 'recovery_code', code: 'curry-leaf' })
  })

  it('says when it was not them, and when the phone made none', async () => {
    const { flow } = await open({ startPasskey: no('wrong_credentials') })
    await flow.addPasskey('wrong')
    expect(flow.now()).toMatchObject({ trouble: 'wrong', doing: false })
    const old = await open({}, NO_PASSKEYS)
    expect(old.flow.now()).toMatchObject({ canPasskey: false })
    await old.flow.addPasskey('murukku-1996')
    expect(old.flow.now()).toMatchObject({ trouble: 'no_passkey' })
  })

  it('signs out the other phones', async () => {
    const { flow } = await open({ signOutOthers: yes({ done: true }) })
    await flow.signOutOthers()
    expect(flow.now()).toMatchObject({ show: 'ways', did: 'signed_out_others' })
    flow.startAgain()
    expect(flow.now()).toMatchObject({ show: 'ways', did: null })
  })
})
