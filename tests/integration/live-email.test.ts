import { expect, it, vi } from 'vitest'
import { WEB_ORIGIN } from '../support/api'
import { invite, newPerson, PASSWORD } from '../support/circles'
import { arjunStartsACircle, must } from '../support/people'
import { refusal, RESEND, RESEND_SETTINGS } from '../support/resend'
import { deploysWorkers } from '../support/worker'
import { joins } from '../support/invitations'

vi.setConfig({ testTimeout: 30_000 })

const deploy = deploysWorkers()
const WITH_EMAIL = { EMAIL: 'resend', ...RESEND_SETTINGS }

it('with EMAIL=resend the live app sends its invitations and password links itself', async () => {
  const live = await deploy(WITH_EMAIL)
  const { arjun, circle } = await arjunStartsACircle(live)
  expect(must(await invite(arjun, circle, 'Meera'))).toEqual({ done: true, linkUrl: null })
  await live.settle()
  const invited = live.resend.delivered[0]
  expect(invited).toMatchObject({ from: RESEND.from, to: 'meera@example.com' })
  const token = /\/join#([\w-]+)/.exec(invited?.text ?? '')?.[1] ?? ''
  must(await joins(live.browser(), token, { password: PASSWORD }))

  must(await live.browser()('requestPasswordReset', { email: 'meera@example.com' }))
  must(await live.browser()('requestPasswordReset', { email: 'nobody@example.com' }))
  await live.settle()
  expect(live.resend.delivered.slice(1).map(({ to }) => to)).toEqual(['meera@example.com'])
  const link = /https:\S+#([\w-]+)/.exec(live.resend.delivered[1]?.text ?? '')
  expect(link?.[0].startsWith(WEB_ORIGIN)).toBe(true)
  must(await live.browser()('finishPasswordReset', { token: link?.[1] ?? '', password: 'jasmine-by-the-well' }))
  expect(live.log()).toBe('')
})

it('a password link that can’t be sent is no different to whoever asked, and the log names nobody', async () => {
  const live = await deploy(WITH_EMAIL)
  await newPerson(live, 'Meera')
  live.resend.answer = refusal(422, 'validation_error')
  must(await live.browser()('requestPasswordReset', { email: 'meera@example.com' }))
  await live.settle()
  expect(live.resend.asked).toHaveLength(1)
  expect(live.log()).not.toBe('')
  for (const word of ['meera', RESEND.apiKey]) expect(live.log().toLowerCase()).not.toContain(word)
})

it.each(Object.keys(RESEND_SETTINGS))('refuses to start with EMAIL=resend but no %s', async (missing) => {
  const live = await deploy({ ...WITH_EMAIL, [missing]: undefined })
  expect((await live.visit('/api/health')).status).toBeGreaterThanOrEqual(500)
  expect(live.log()).toContain(missing)
  expect(live.log()).not.toContain(RESEND.apiKey)
})
