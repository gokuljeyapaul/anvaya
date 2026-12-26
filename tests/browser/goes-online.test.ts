import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LIVE, ThreadId } from '@anvaya/shared'
import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { inPage, openBrowser } from '../../scripts/integrate/browser.js'
import type { Tab } from '../../scripts/integrate/browser.js'
import { FLOWS } from '../../scripts/integrate/flows.js'
import { ARJUN, CIRCLE } from '../../scripts/integrate/made-up.js'
import { play } from '../../scripts/integrate/play.js'
import { whatIsMissing } from '../../scripts/release/complete.js'
import { chosenDesign, readChoice } from '../../scripts/release/design.js'
import { runsAtCloudflare } from '../support/at-cloudflare'
import { openBrowser as openClient } from '../support/browser'
import { VOICES } from '../support/made/voices'
import { must } from '../support/people'
import { R2 } from '../support/r2'
import { temporaryFolders } from '../support/temporary'
import { makeCertificate, showStorage } from './support/at-its-address'
import {
  hearsOnTheLine,
  kindOfIcon,
  makesAndUsesAPasskey,
  tellsWhatIsRefused,
  wrongWithManifest,
  wrongWithWorkers,
} from './support/in-page'

/**
 * Every design that may go online, built as Release and Deploy build it, and opened by a real browser at its real
 * address: from the real Worker, with its headers. Nothing leaves this machine.
 */
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const newFolder = temporaryFolders()
const upload = runsAtCloudflare()
const HERE = ['app', 'lamp']
  .map((id) => readChoice(JSON.stringify({ design: id, front: 'design' })).design)
  .filter(({ folder }) => existsSync(join(ROOT, folder)))
const STORAGE = new URL(R2.endpoint).host
const PATIENCE = { timeout: 20_000, interval: 200 }

it('one of them is what online.json says', () => {
  expect(HERE.map(({ id }) => id)).toContain(chosenDesign().design.id)
})

/** Whoever isn't signed in is told so with an error. And the teaser asks GitHub for its films, which aren't there here. */
const isAsItShouldBe = (url: string) => url.includes('/api/') || url.startsWith('https://raw.githubusercontent.com/')

describe.each(HERE)('$name', ({ id, folder }) => {
  let there: Awaited<ReturnType<typeof upload>>
  let browser: Awaited<ReturnType<typeof openBrowser>>
  let work = ''
  /** What it lacks. It is only shown in front when that is nothing, and then its screens are used too. */
  let missing: string[] = []
  let everyMinute: ReturnType<typeof setInterval>

  beforeAll(async () => {
    work = await newFolder()
    const built = join(work, 'built')
    const root = join(ROOT, folder)
    const to = (outDir: string) =>
      build({
        ...{ root, configFile: join(root, 'vite.config.ts'), logLevel: 'error' },
        build: { outDir, emptyOutDir: true, chunkSizeWarningLimit: 2000 },
      })
    await to(built)
    missing = whatIsMissing(built)
    const host = 'anvaya.dabll.ing'
    const certificate = await makeCertificate(work, [host, STORAGE, `*.${STORAGE}`])
    there = await upload({
      choice: { design: id, front: missing.length > 0 ? 'teaser' : 'design' },
      website: to,
      shown: { httpsKey: certificate.key, httpsCert: certificate.cert },
    })
    expect(there.origin).toBe(`https://${host}`)
    const { port } = await there.cloudflare.ready
    const storage = String(await showStorage(there.r2, certificate))
    const voice = join(work, 'voice.wav')
    await writeFile(voice, VOICES['audio/wav']?.() ?? '')
    const at = [
      `MAP ${host}:443 127.0.0.1:${port}`,
      `MAP ${STORAGE}:443 127.0.0.1:${storage}`,
      `MAP *.${STORAGE}:443 127.0.0.1:${storage}`,
      'MAP * ~NOTFOUND',
      'EXCLUDE 127.0.0.1',
    ]
    browser = await openBrowser(voice, [
      `--host-resolver-rules=${at.join(' , ')}`,
      `--ignore-certificate-errors-spki-list=${certificate.trust}`,
    ])
    // Cloudflare does this once a minute.
    const worker = await there.cloudflare.getWorker()
    everyMinute = setInterval(() => void worker.scheduled({ cron: '* * * * *' }).catch(() => undefined), 1000)
  }, 180_000)
  afterAll(async () => {
    clearInterval(everyMinute)
    await browser.close()
  }, 60_000)

  /** A phone that remembers whatever the browser didn't like. */
  async function newPhone(link = '') {
    const tab = await browser.newPhone()
    const wrong: string[] = []
    const lines: number[] = []
    await watch(tab, wrong, lines)
    if (link !== '') await opens(tab, link)
    return { ...tab, wrong, lines }
  }
  async function watch({ ask, on }: Tab, wrong: string[], lines: number[]) {
    for (const area of ['Page', 'Runtime', 'Network', 'Log']) await ask(`${area}.enable`)
    await ask('Page.addScriptToEvaluateOnNewDocument', { source: `(${String(tellsWhatIsRefused)})()` })
    on('Runtime.exceptionThrown', (said) => wrong.push(JSON.stringify(said).slice(0, 500)))
    on('Runtime.consoleAPICalled', ({ type, args }: { type: string; args: { value?: unknown }[] }) => {
      if (type === 'error') wrong.push(args.map(({ value }) => String(value)).join(' '))
    })
    on('Log.entryAdded', ({ entry }: { entry: { source: string; level: string; text: string; url?: string } }) => {
      if (entry.source === 'network' && entry.level === 'error' && !isAsItShouldBe(entry.url ?? ''))
        wrong.push(`${entry.text} ${entry.url ?? ''}`)
    })
    on('Network.webSocketHandshakeResponseReceived', ({ response }: { response: { status: number } }) =>
      lines.push(response.status),
    )
  }
  async function opens(tab: Tab, url: string) {
    await tab.ask('Page.navigate', { url })
    await vi.waitFor(async () => {
      expect(await inPage(tab, () => [location.href.startsWith('https:'), document.readyState])).toEqual([
        true,
        'complete',
      ])
    }, PATIENCE)
  }
  const flowCalled = (name: string) => {
    const flow = FLOWS.find((one) => one.id === name)
    if (!flow) throw new Error(`No flow is called ${name}`)
    return flow
  }

  it('opens from the root address and from every other, with nothing refused, and with its icon', async () => {
    const phone = await newPhone()
    for (const path of ['/', '/answer', '/join', '/circles/nothing-here']) {
      await opens(phone, there.origin + path)
      await vi.waitFor(async () => {
        const said = (await inPage(phone, () => document.body.innerText)) as string
        expect(said.trim(), path).not.toBe('')
      }, PATIENCE)
      expect(await inPage(phone, () => document.title), path).toContain('Anvaya')
    }
    expect(phone.wrong).toEqual([])
    if (missing.length === 0) expect(await inPage(phone, kindOfIcon)).toMatch(/^image\//)
  }, 60_000)

  it('still shows the film at the address that was handed in for the hackathon', async () => {
    const phone = await newPhone(`${there.origin}/#demo-day-1`)
    const theFilm = () => {
      const player = document.querySelector('#demo-day-1')
      const { top = -1 } = player?.getBoundingClientRect() ?? {}
      return [location.hash, document.querySelector('#demo-play') !== null, top >= 0 && top < innerHeight]
    }
    await vi.waitFor(async () => {
      expect(await inPage(phone, theFilm)).toEqual(['#demo-day-1', true, true])
    }, PATIENCE)
    expect(phone.wrong).toEqual([])
  }, 60_000)

  it('has a manifest and a service worker only if they work from the root address', async () => {
    const phone = await newPhone(`${there.origin}/answer`)
    expect(await inPage(phone, wrongWithManifest)).toEqual([])
    expect(await inPage(phone, wrongWithWorkers)).toEqual([])
  }, 60_000)

  it('makes a passkey and comes back with it, and has a live line', async () => {
    const phone = await newPhone(`${there.origin}/answer`)
    await phone.ask('WebAuthn.enable')
    const options = {
      ...{ protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true },
      ...{ isUserVerified: true, automaticPresenceSimulation: true },
    }
    await phone.ask('WebAuthn.addVirtualAuthenticator', { options })
    expect(await inPage(phone, makesAndUsesAPasskey)).toEqual({ statuses: [201, 204, 200], site: 'anvaya.dabll.ing' })
    expect(await inPage(phone, hearsOnTheLine, `/api/v1${LIVE.path}`, LIVE.ping)).toBe(LIVE.pong)
  }, 60_000)

  it('Arjun asks, and Appa opens his private link and answers, on its own screens', async ({ skip }) => {
    if (missing.length > 0) skip(`It isn’t complete: ${missing.join(', and ')}`)
    const { call } = openClient({ send: there.visit, baseUrl: `${there.origin}/api`, origin: there.origin })
    must(await call('signUp', { ...ARJUN, language: 'en-IN' }))
    const circle = must(await call('startCircle', { ...CIRCLE, teller: { ...CIRCLE.teller, language: 'ta-IN' } }))
    const how = { url: `${there.origin}/`, folder: work, pace: 0, waits: 20_000 }
    const arjun = await newPhone()
    const asked = await play(arjun, flowCalled('ask'), how)
    expect([asked.stoppedAt, asked.link, arjun.wrong]).toEqual([null, expect.stringContaining('/answer#'), []])
    // It is open by itself, as long as he is there.
    expect(arjun.lines).toContain(101)
    // The question is looked at before anybody hears it. Until then, his link doesn't open.
    await vi.waitFor(async () => {
      const [thread] = must(await call('seeThreads', { circleId: circle.id })).items
      const { turns } = must(await call('seeThread', { threadId: thread?.id ?? ThreadId.parse('') }))
      expect(turns.map(({ check }) => check?.status ?? 'fine')).toEqual(['fine'])
    }, PATIENCE)
    const appa = await newPhone()
    const answered = await play(appa, flowCalled('answer'), { ...how, url: asked.link ?? '' })
    expect([answered.steps.at(-1)?.name, answered.stoppedAt, appa.wrong]).toEqual(['answer.thanks', null, []])
    expect(there.strays).toEqual([])
  }, 120_000)

  it('somebody opens an invitation, and joins', async ({ skip }) => {
    if (missing.length > 0) skip(`It isn’t complete: ${missing.join(', and ')}`)
    const meena = await newPhone()
    const how = { url: `${there.origin}/`, folder: work, pace: 0, waits: 20_000 }
    const { stoppedAt, steps } = await play(meena, flowCalled('begin'), { ...how, newPhone: () => newPhone() })
    expect([steps.at(-1)?.name, stoppedAt, meena.wrong]).toEqual(['home.ask', null, []])
  }, 120_000)
})
