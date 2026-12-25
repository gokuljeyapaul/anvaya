import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { startsLocally, watchTerminal } from '../support/local'
import type { Entered } from '../support/passkeys'
import { startsChrome } from './support/chrome'
import type { Tab } from './support/chrome'
import { startSite } from './support/site'

const start = startsLocally()
const startChrome = startsChrome()

interface Said {
  status: number
  body: unknown
}

/** Chrome makes and uses the passkeys here, so our own idea of what a phone sends is checked as well. */
describe('in a real browser', () => {
  let tab: Tab
  let origin: string

  beforeAll(async () => {
    const site = await startSite()
    ;({ origin } = site)
    watchTerminal()
    site.connect((await start({ DATABASE: 'memory', FILES: 'memory', WEB_ORIGIN: origin })).url())
    tab = await startChrome()
  }, 60_000)
  afterEach(async () => {
    vi.restoreAllMocks()
    await tab.removePhones()
  })

  const ask = (method: string, path: string, body?: object) =>
    tab.run(`ask('${method}', '${path}', ${JSON.stringify(body ?? {})})`) as Promise<Said>
  const optionsFrom = async (path: string, body?: object) => {
    const { status, body: said } = await ask('POST', path, body)
    expect([path, status]).toEqual([path, 200])
    return JSON.stringify((said as { options: unknown }).options)
  }
  const KAMALA = { name: 'Kamala', language: 'ta-IN' }

  it('someone makes an account, signs out, and comes back without typing', async () => {
    await tab.open(`${origin}/`)
    const phone = await tab.addPhone()
    const made = await tab.run(`create(${await optionsFrom('/accounts/passkey/options', KAMALA)})`)
    const passkey = { passkeyName: 'My phone', passkey: made }
    const entered = await ask('POST', '/accounts/passkey', { ...KAMALA, ...passkey })
    expect(entered).toMatchObject({ status: 201, body: { person: { name: 'Kamala' } } })
    expect((entered.body as Entered).recoveryCode).not.toBe('')
    expect(await phone.kept()).toBe(1)
    expect((await ask('GET', '/home')).status).toBe(200)
    // Scripts on the page can't see the session.
    expect(await tab.run('document.cookie')).toBe('')

    expect((await ask('DELETE', '/sessions/current')).status).toBe(204)
    expect((await ask('GET', '/home')).status).toBe(401)
    const used = await tab.run(`use(${await optionsFrom('/sessions/passkey/options')})`)
    expect(await ask('POST', '/sessions/passkey', { passkey: used })).toMatchObject({
      status: 200,
      body: { name: 'Kamala' },
    })
    expect((await ask('GET', '/home')).status).toBe(200)
  })

  it('a phone that can’t check who holds it makes nothing', async () => {
    await tab.open(`${origin}/`)
    const phone = await tab.addPhone({ checks: false })
    const options = await optionsFrom('/accounts/passkey/options', KAMALA)
    expect(await tab.run(`create(${options}).then(() => 'made', ({ name }) => name)`)).toBe('NotAllowedError')
    expect(await phone.kept()).toBe(0)
  })

  it('a page at another address can’t use what we ask for', async () => {
    await tab.open(`${origin}/`)
    const options = await optionsFrom('/accounts/passkey/options', KAMALA)
    await tab.addPhone()
    await tab.open(origin.replace('localhost', '127.0.0.1') + '/')
    expect(await tab.run(`create(${options}).then(() => 'made', ({ name }) => name)`)).toBe('SecurityError')
  })
})
