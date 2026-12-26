import { describe, expect, it } from 'vitest'
import { createForgotten, createNewPassword } from '../../web/src/flows/new-password'
import { no, scripted, yes } from '../support/flows'

const LIMITS = { messageSeconds: 60, storySeconds: 300 }
const done = yes({ done: true })

describe('a forgotten password', () => {
  it.each([
    ['no email can be sent', yes(LIMITS)],
    ['nobody can say', no('offline')],
  ])('offers nothing while %s', async (_why, seeLimits) => {
    const { call, times } = scripted({ seeLimits, requestPasswordReset: done })
    const flow = createForgotten(call)
    expect(flow.now()).toEqual({ show: 'not_offered' })
    await flow.open()
    await flow.ask('arjun@example.com')
    expect(flow.now()).toEqual({ show: 'not_offered' })
    expect(times('requestPasswordReset')).toBe(0)
  })

  async function offered(requestPasswordReset: unknown) {
    const backend = scripted({ seeLimits: yes({ ...LIMITS, newPasswordByEmail: true }), requestPasswordReset })
    const flow = createForgotten(backend.call)
    await flow.open()
    expect(flow.now()).toEqual({ show: 'form', sending: false, trouble: null })
    return { backend, flow }
  }

  it('is asked for by email, and never says whether there is an account', async () => {
    const { backend, flow } = await offered(done)
    await flow.ask(' arjun@example.com ')
    expect(backend.asked.at(-1)).toEqual({ name: 'requestPasswordReset', input: { email: 'arjun@example.com' } })
    expect(flow.now()).toEqual({ show: 'sent' })
  })

  it('says what is wrong with an email before anything is sent', async () => {
    const { backend, flow } = await offered(done)
    await flow.ask('arjun')
    expect(flow.now()).toMatchObject({ show: 'form', trouble: 'email' })
    expect(backend.times('requestPasswordReset')).toBe(0)
  })

  it.each([
    ['too_many_tries', 'too_many_tries'],
    ['offline', 'offline'],
    ['internal', 'failed'],
  ])('%s shows as %s, and the form stays', async (error, trouble) => {
    const { flow } = await offered(no(error))
    await flow.ask('arjun@example.com')
    expect(flow.now()).toEqual({ show: 'form', sending: false, trouble })
  })
})

describe('choosing a new password with the link from the email', () => {
  it('needs the link, and then they sign in with it', async () => {
    const { call, asked } = scripted({ finishPasswordReset: done })
    const flow = createNewPassword(call, 'a-token')
    expect(flow.now()).toEqual({ show: 'form', sending: false, trouble: null })
    await flow.choose('a-better-password')
    expect(asked).toEqual([{ name: 'finishPasswordReset', input: { token: 'a-token', password: 'a-better-password' } }])
    expect(flow.now()).toEqual({ show: 'chosen' })
  })

  it('without what follows # in the address, cut off, or once it was used, the link is no good', async () => {
    expect(createNewPassword(scripted({}).call, null).now()).toEqual({ show: 'link_unusable' })
    for (const error of ['link_unusable', 'invalid_request']) {
      const flow = createNewPassword(scripted({ finishPasswordReset: no(error) }).call, 'a-token')
      await flow.choose('a-better-password')
      expect(flow.now()).toEqual({ show: 'link_unusable' })
    }
  })

  it('says that a password is too short, and can be tried again when there was no connection', async () => {
    const backend = scripted({})
    const flow = createNewPassword(backend.call, 'a-token')
    await flow.choose('short')
    expect(flow.now()).toMatchObject({ trouble: 'password_too_short' })
    expect(backend.asked).toEqual([])
    await flow.choose('a-better-password')
    expect(flow.now()).toEqual({ show: 'form', sending: false, trouble: 'offline' })
    backend.answers.finishPasswordReset = done
    await flow.choose('a-better-password')
    expect(flow.now()).toEqual({ show: 'chosen' })
  })
})
