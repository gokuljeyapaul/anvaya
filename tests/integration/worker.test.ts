import { expect, it, vi } from 'vitest'
import { WEB_ORIGIN } from '../support/api'
import { newPerson, PASSWORD } from '../support/circles'
import { closeAccount } from '../support/closing'
import { LIVE_SECRETS } from '../support/live'
import { ARJUN, arjunAsksAppa, must } from '../support/people'
import { expectProblem } from '../support/problems'
import { PAGE, appaAnswersFromAfar, deploysWorkers } from '../support/worker'

vi.setConfig({ testTimeout: 30_000 })

const deploy = deploysWorkers()

it('a story travels the whole way: asked, told, sent to Sarvam and called back, all at our own address', async () => {
  const live = await deploy()
  const asked = await arjunAsksAppa(live)
  expect(asked.linkUrl.startsWith(`${WEB_ORIGIN}/answer#`)).toBe(true)
  await appaAnswersFromAfar(live, asked.linkUrl)
  await live.settle()
  await live.tick()

  // Only WEB_ORIGIN says where we live, so this must follow from it.
  const callback = live.sarvam.nextCallback()
  expect(callback?.url).toBe(`${WEB_ORIGIN}/api/callbacks/speech`)
  const { url = '', headers } = callback ?? {}
  const told = await live.visit(url, { method: 'POST', headers: headers ?? {}, body: (await callback?.text()) ?? '' })
  expect(told.status).toBe(200)
  await live.settle()
  const { turns } = must(await asked.arjun('seeThread', { threadId: asked.thread.id }))
  expect(JSON.stringify(turns)).toContain('In English')
  expect(live.strays).toEqual([])
  expect(live.log()).toBe('')
})

it('catches up once a minute, and leaves no connection open behind any run', async () => {
  const live = await deploy()
  const { call } = await newPerson(live, 'Meera')
  must(await closeAccount(call, { password: PASSWORD }))
  await live.settle()
  expect(live.pooler.most()).toBeGreaterThan(0)
  await expect.poll(live.pooler.open).toBe(0)

  // Work left over from a run that was cut off.
  await live.pooler.db.exec('truncate event')
  await live.pooler.db.exec(`insert into event (kind, thing_id) values ('account_closed', gen_random_uuid())`)
  const before = live.supabase.asked.length
  await live.tick()
  expect(live.supabase.asked.length).toBeGreaterThan(before)
  await expect.poll(live.pooler.open).toBe(0)
})

it('shows the website at every address but the API’s, and never the website as an answer from the API', async () => {
  const live = await deploy()
  for (const path of ['/', '/join', '/answer', '/circles/some-circle', '/apiary']) {
    expect(await (await live.visit(path)).text(), path).toBe(PAGE)
  }
  expect(live.pages).toHaveLength(5)
  // Opening a page costs no database.
  expect(live.pooler.most()).toBe(0)

  for (const path of ['/api', '/api/', '/api/nothing-here', '/api/join']) {
    const answer = await live.visit(path)
    await expectProblem(answer, 404, 'not_found')
  }
  // Without /api it is a page, never the API.
  expect((await live.visit('/home')).headers.get('content-type')).toContain('text/html')
  expect(live.pages).toHaveLength(6)
})

it('says it is well only when it can reach its database', async () => {
  const live = await deploy()
  const well = await live.visit('/api/health')
  expect([well.status, await well.json()]).toEqual([200, { ok: true }])
  live.env.VERSION = 'v0.2.0'
  live.env.DEPLOYMENT = '123-1'
  const named = { ok: true, version: 'v0.2.0', deployment: '123-1' }
  expect(await (await live.visit('/api/health')).json()).toEqual(named)
  live.env.HYPERDRIVE = { connectionString: 'postgresql://someone:coconut-husk@127.0.0.1:1/postgres' }
  expect((await live.visit('/api/health')).status).toBeGreaterThanOrEqual(500)
})

/** Nothing is served, nothing outside is asked, and the log names the setting but shows no value. */
async function refuses(settings: Record<string, unknown>, named: string): Promise<void> {
  const live = await deploy(settings)
  await expectProblem(await live.visit('/api/v1/me'), 500, 'internal')
  expect((await live.visit('/api/health')).status).toBeGreaterThanOrEqual(500)
  expect(live.log()).toContain(named)
  await live.tick().catch(() => undefined)
  expect([live.pooler.most(), live.supabase.asked, live.r2.steps, live.sarvam.sent]).toEqual([0, [], [], []])
  for (const secret of [...Object.values(LIVE_SECRETS), 'coconut-husk']) expect(live.log()).not.toContain(secret)
}

it.each([undefined, null, {}, { connectionString: '' }])(
  'refuses to start without Hyperdrive, and never goes to the database around it: %j',
  async (binding) => {
    const live = await deploy()
    const around = { DATABASE_URL: live.pooler.url(), DATABASE_CA: live.pooler.certificate }
    await refuses({ HYPERDRIVE: binding, ...around }, 'HYPERDRIVE')
    expect(live.pooler.most()).toBe(0)
  },
)

it.each([
  ['APP_ENV', undefined],
  ['APP_ENV', 'building'],
  ['DATABASE', 'memory'],
  ['FILES', undefined],
  ['SIGN_IN', 'rehearsal'],
  ['EMAIL', 'rehearsal'],
  ['EMAIL', undefined],
  ['AI', 'rehearsal'],
  ['AI_STORY', 'ollama'],
])('refuses to pretend: %s=%s', async (setting, value) => {
  await refuses({ [setting]: value }, setting)
})

it.each(Object.keys(LIVE_SECRETS))('refuses to start without %s', async (missing) => {
  await refuses({ [missing]: undefined }, missing)
})

it.each([
  ['short', 'tamarind'],
  ['31 bytes', Buffer.alloc(31, 7).toString('base64')],
  ['a sentence somebody thought of', 'the crow who counted every single star above Madurai'],
])('refuses a LINK_SECRET that could be guessed: %s', async (_why, value) => {
  const live = await deploy({ LINK_SECRET: value })
  expect((await live.visit('/api/health')).status).toBeGreaterThanOrEqual(500)
  expect(live.log()).toContain('LINK_SECRET')
  expect(live.log()).not.toContain(value)
})

it('says what went wrong in its log, and nothing about whom', async () => {
  const live = await deploy()
  await live.pooler.db.exec(`alter table person add constraint nobody_new check (name = '')`)
  const answer = await live.browser()('signUp', ARJUN)
  expect(answer).toEqual({ ok: false, error: 'internal' })
  await live.settle()
  const log = live.log()
  expect(log).not.toBe('')
  // Postgres itself repeats the whole row.
  const never = [
    ARJUN.name,
    ARJUN.email,
    ARJUN.password,
    live.supabase.logins[0]?.id ?? '-',
    'coconut-husk',
    'example.com',
  ]
  for (const word of [...never, ...Object.values(LIVE_SECRETS)]) expect(log).not.toContain(word)
})
