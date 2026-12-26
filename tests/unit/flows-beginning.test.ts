import { describe, expect, it } from 'vitest'
import { createInvite } from '../../web/src/flows/invite'
import { createJoin } from '../../web/src/flows/join'
import type { Passkeys } from '../../web/src/flows/passkeys'
import { createSignIn } from '../../web/src/flows/sign-in'
import { createSignUp } from '../../web/src/flows/sign-up'
import { createStartCircle } from '../../web/src/flows/start-circle'
import { no, scripted, yes } from '../support/flows'

const KAMALA = { id: 'kamala', name: 'Kamala', language: 'ta-IN', joined: true }
const NEW = { name: ' Kamala ', email: 'kamala@example.com', password: 'coffee-at-dawn', language: 'ta-IN' } as const
const OPTIONS = yes({ options: { challenge: 'sign this' } })
const ENTERED = yes({ person: KAMALA, recoveryCode: 'filter-coffee' })

/** A phone that can keep passkeys, or one whose owner says no when it asks. */
function phone({ possible = true, agrees = true } = {}) {
  const answer = (made: object) => () => (agrees ? Promise.resolve(made as never) : Promise.reject(new Error('No')))
  return {
    possible: () => Promise.resolve(possible),
    deviceName: () => 'Android',
    create: answer({ id: 'new' }),
    use: answer({ id: 'used' }),
  } satisfies Passkeys
}

describe('opening an account', () => {
  it('works with a password, and the name goes without the spaces around it', async () => {
    const backend = scripted({ signUp: yes(KAMALA) })
    const flow = createSignUp(backend.call, phone())
    await flow.open()
    expect(flow.now()).toEqual({ show: 'form', canPasskey: true, sending: false, trouble: null })
    await flow.withPassword(NEW)
    expect(backend.asked).toEqual([{ name: 'signUp', input: { ...NEW, name: 'Kamala' } }])
    expect(flow.now()).toEqual({ show: 'signed_in' })
  })

  it.each([
    [{ name: ' ' }, 'name'],
    [{ name: 'www.kamala.example' }, 'name'],
    [{ email: 'kamala' }, 'email'],
    [{ password: 'coffee' }, 'password_too_short'],
    [{ password: 'காபி'.repeat(10) }, 'password_too_long'],
  ])('says what is wrong with %o before it asks anybody', async (wrong, trouble) => {
    const backend = scripted({})
    const flow = createSignUp(backend.call, phone())
    await flow.withPassword({ ...NEW, ...wrong })
    expect(flow.now()).toMatchObject({ show: 'form', sending: false, trouble })
    expect(backend.asked).toEqual([])
  })

  it.each([
    ['wrong_credentials', 'taken'],
    ['too_many_tries', 'too_many_tries'],
    ['offline', 'offline'],
    ['internal', 'failed'],
  ])('%s shows as %s, and the form stays', async (error, trouble) => {
    const flow = createSignUp(scripted({ signUp: no(error) }).call, phone())
    await flow.withPassword(NEW)
    expect(flow.now()).toMatchObject({ show: 'form', sending: false, trouble })
  })

  it('with a passkey, shows the code until they wrote it down', async () => {
    const backend = scripted({ startPasskeyAccount: OPTIONS, finishPasskeyAccount: ENTERED })
    const flow = createSignUp(backend.call, phone())
    await flow.withPasskey(NEW)
    const said = { name: 'Kamala', language: 'ta-IN' }
    expect(backend.asked).toEqual([
      { name: 'startPasskeyAccount', input: said },
      { name: 'finishPasskeyAccount', input: { ...said, passkeyName: 'Android', passkey: { id: 'new' } } },
    ])
    expect(flow.now()).toEqual({ show: 'recovery_code', code: 'filter-coffee' })
    // React may open it once more. The code would be gone for good.
    await flow.open()
    expect(flow.now()).toMatchObject({ show: 'recovery_code' })
    flow.writtenDown()
    expect(flow.now()).toEqual({ show: 'signed_in' })
  })

  it('opens nothing when the phone made no passkey, and leaves the form', async () => {
    const backend = scripted({ startPasskeyAccount: OPTIONS })
    const flow = createSignUp(backend.call, phone({ agrees: false }))
    await flow.withPasskey(NEW)
    expect(flow.now()).toMatchObject({ show: 'form', sending: false, trouble: 'no_passkey' })
    expect(backend.times('finishPasskeyAccount')).toBe(0)
  })

  it('offers no passkey where the phone can’t keep one', async () => {
    const flow = createSignUp(scripted({}).call, phone({ possible: false }))
    await flow.open()
    expect(flow.now()).toMatchObject({ canPasskey: false })
  })

  it('sends once, however often they press', async () => {
    const backend = scripted({ signUp: yes(KAMALA) })
    const flow = createSignUp(backend.call, phone())
    await Promise.all([flow.withPassword(NEW), flow.withPassword(NEW)])
    expect(backend.times('signUp')).toBe(1)
  })
})

describe('coming back with a passkey', () => {
  it('needs nothing typed', async () => {
    const backend = scripted({ startPasskeySignIn: OPTIONS, finishPasskeySignIn: yes(KAMALA) })
    const flow = createSignIn(backend.call, phone())
    await flow.open()
    expect(flow.now()).toMatchObject({ canPasskey: true })
    await flow.withPasskey()
    expect(flow.now()).toEqual({ show: 'signed_in', me: KAMALA })
  })

  it.each([
    [false, 'no_passkey'],
    [true, 'no_passkey'],
  ])('when the phone has none, or ours isn’t among them, the form stays', async (agrees, trouble) => {
    const answers = { startPasskeySignIn: OPTIONS, finishPasskeySignIn: no('wrong_credentials') }
    const flow = createSignIn(scripted(answers).call, phone({ agrees }))
    await flow.withPasskey()
    expect(flow.now()).toMatchObject({ show: 'form', sending: false, trouble })
  })
})

describe('starting a circle', () => {
  it('needs only a name', async () => {
    const circle = { id: 'circle', name: 'Raman family', members: [] }
    const backend = scripted({ startCircle: yes(circle) })
    const flow = createStartCircle(backend.call)
    await flow.start(' ')
    expect(flow.now()).toMatchObject({ show: 'form', trouble: 'name' })
    await flow.start(' Raman family ')
    const sendId = expect.any(String) as string
    expect(backend.asked).toEqual([{ name: 'startCircle', input: { name: 'Raman family', sendId } }])
    expect(flow.now()).toEqual({ show: 'started', circle })
  })

  it('never starts a second one when no answer came, and says when the first has another name', async () => {
    const backend = scripted({ startCircle: no('offline') })
    const flow = createStartCircle(backend.call)
    await flow.start('Raman family')
    await flow.start('Raman family')
    const [first, second] = backend.asked
    expect(first?.input).toHaveProperty('sendId')
    expect(second).toEqual(first)
    backend.answers.startCircle = no('already_sent')
    await flow.start('Ramans')
    expect(flow.now()).toMatchObject({ show: 'form', trouble: 'already_sent' })
  })
})

describe('inviting', () => {
  const members = [KAMALA, { ...KAMALA, id: 'raman', name: 'Raman', callName: 'Appa', joined: false }]
  const seeCircle = yes({ id: 'circle', name: 'Raman family', members })
  const MEERA = { name: 'Meera', callName: '', language: 'en-IN' } as const
  const invited = (linkUrl: string | null) => yes({ done: true, linkUrl })

  async function inviting(answers: object) {
    const backend = scripted({ seeCircle, ...answers })
    const flow = createInvite({ call: backend.call, circleId: 'circle' as never })
    await flow.open()
    return { backend, flow }
  }

  it('gives a link to pass on, and calls them by their name when nothing else was said', async () => {
    const { backend, flow } = await inviting({ invite: invited('https://anvaya.test/join#x') })
    await flow.invite(MEERA)
    const who = { kind: 'new', name: 'Meera', callName: 'Meera', language: 'en-IN' }
    expect(backend.asked.at(-1)).toEqual({ name: 'invite', input: { circleId: 'circle', who } })
    expect(flow.now()).toMatchObject({ show: 'invited', name: 'Meera', linkUrl: 'https://anvaya.test/join#x' })
    flow.another()
    expect(flow.now()).toMatchObject({ show: 'form', trouble: null })
  })

  it('knows who is there without an account, and invites them to their own place', async () => {
    const { backend, flow } = await inviting({ invite: invited('https://anvaya.test/join#x') })
    const state = flow.now()
    if (state.show !== 'form') throw new Error(`It shows ${state.show}`)
    expect(state.notJoined).toEqual([{ personId: 'raman', name: 'Appa' }])
    for (const one of state.notJoined) await flow.inviteToTheirPlace(one)
    const who = { kind: 'already_here', personId: 'raman' }
    expect(backend.asked.at(-1)).toEqual({ name: 'invite', input: { circleId: 'circle', who } })
    expect(flow.now()).toMatchObject({ show: 'invited', name: 'Appa' })
  })

  it.each([
    ['too_many_tries', 'too_many_today'],
    ['circle_full', 'circle_full'],
    ['not_found', 'not_allowed'],
    ['sign_in_required', 'signed_out'],
    ['offline', 'offline'],
  ])('%s shows as %s', async (error, trouble) => {
    const { flow } = await inviting({ invite: no(error) })
    await flow.invite(MEERA)
    expect(flow.now()).toMatchObject({ show: 'form', sending: false, trouble })
  })
})

describe('joining from an invitation', () => {
  const invitation = { invitedBy: 'Arjun', circleName: 'Raman family', name: 'Kamala', needsEmail: true }
  const LOGIN = { email: 'kamala@example.com', password: 'coffee-at-dawn' }
  const seen = { seeInvitation: yes(invitation), seeProfile: no('sign_in_required') }

  async function opened(answers: object, passkeys = phone()) {
    const backend = scripted({ ...seen, ...answers })
    const flow = createJoin(backend.call, passkeys)
    await flow.open()
    return { backend, flow }
  }

  it('shows who invites them, and joins with a password', async () => {
    const { backend, flow } = await opened({ join: yes(KAMALA) })
    expect(flow.now()).toMatchObject({ show: 'invitation', invitation, me: null, canPasskey: true, trouble: null })
    await flow.withPassword(LOGIN)
    expect(backend.asked.at(-1)).toEqual({ name: 'join', input: LOGIN })
    expect(flow.now()).toEqual({ show: 'joined' })
  })

  it('leaves the email out where the invitation has one', async () => {
    const { backend, flow } = await opened({
      seeInvitation: yes({ ...invitation, needsEmail: false }),
      join: yes(KAMALA),
    })
    await flow.withPassword({ ...LOGIN, email: '' })
    expect(backend.asked.at(-1)).toEqual({ name: 'join', input: { password: LOGIN.password } })
  })

  it('joins with a passkey, and shows the code', async () => {
    const { backend, flow } = await opened({ startPasskeyJoin: OPTIONS, finishPasskeyJoin: ENTERED })
    await flow.withPasskey()
    const input = { passkeyName: 'Android', passkey: { id: 'new' } }
    expect(backend.asked.at(-1)).toEqual({ name: 'finishPasskeyJoin', input })
    expect(flow.now()).toEqual({ show: 'recovery_code', code: 'filter-coffee' })
    flow.writtenDown()
    expect(flow.now()).toEqual({ show: 'joined' })
  })

  it('whoever is signed in already only says yes', async () => {
    const { flow } = await opened({ seeProfile: yes(KAMALA), acceptInvitation: yes({ done: true }) })
    expect(flow.now()).toMatchObject({ me: KAMALA })
    await flow.accept()
    expect(flow.now()).toEqual({ show: 'joined' })
  })

  it('no is a proper answer', async () => {
    const { flow } = await opened({ declineInvitation: yes({ done: true }) })
    await flow.decline()
    expect(flow.now()).toEqual({ show: 'declined' })
  })

  it.each([
    ['link_unusable', 'link_unusable'],
    ['sign_in_required', 'link_unusable'],
    ['offline', 'offline'],
    ['too_many_tries', 'failed'],
  ])('an invitation that says %s shows %s', async (error, show) => {
    const { flow } = await opened({ seeInvitation: no(error) })
    expect(flow.now()).toEqual({ show })
  })

  it.each([
    ['wrong_credentials', { show: 'invitation', trouble: 'taken' }],
    ['too_many_tries', { show: 'invitation', trouble: 'too_many_tries' }],
    ['offline', { show: 'invitation', trouble: 'offline' }],
    ['link_unusable', { show: 'link_unusable' }],
  ])('%s while joining shows as %o', async (error, state) => {
    const { flow } = await opened({ join: no(error) })
    await flow.withPassword(LOGIN)
    expect(flow.now()).toMatchObject(state)
  })
})
