import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { build } from 'vite'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { inPage, openBrowser } from '../../scripts/integrate/browser.js'
import { openSite } from '../../scripts/integrate/site.js'
import { PASSWORD } from '../support/circles'
import { linkToPlace } from '../support/confirming'
import { accepts } from '../support/invitations'
import { startsLocally, watchTerminal } from '../support/local'
import { VOICES } from '../support/made/voices'
import { appaIn, arjunStartsACircle, must } from '../support/people'
import { temporaryFolders } from '../support/temporary'
import { deletePost, writes } from '../support/timelines'

/** SPEC 28.1 in a real browser, behind the same site that the films are made with. */
const newFolder = temporaryFolders()
const start = startsLocally()
let browser: Awaited<ReturnType<typeof openBrowser>>
let site: Awaited<ReturnType<typeof openSite>>
const asked: string[] = []

beforeAll(async () => {
  watchTerminal()
  const folder = await newFolder()
  const voice = join(folder, 'voice.wav')
  await writeFile(voice, VOICES['audio/wav']?.() ?? '')
  const root = fileURLToPath(new URL('../support/open-page', import.meta.url))
  const outDir = join(folder, 'built')
  await build({ root, configFile: false, logLevel: 'error', plugins: [react()], build: { outDir, emptyOutDir: true } })
  site = await openSite(({ path }) => void asked.push(path))
  site.show(outDir)
  browser = await openBrowser(voice)
}, 120_000)
afterAll(async () => {
  await browser.close()
  site.close()
}, 60_000)

it('what Arjun takes back goes from the page that Appa has open, without anybody touching it', async () => {
  const local = await start({ DATABASE: 'memory', FILES: 'memory', WEB_ORIGIN: site.origin })
  site.connect(Number(new URL(local.url()).port))
  const { arjun, circle } = await arjunStartsACircle(local)
  const appa = local.browser()
  must(await appa('signUp', { name: 'Raman', language: 'ta-IN', email: 'appa@example.com', password: PASSWORD }))
  must(await accepts(appa, await linkToPlace(arjun, circle, appaIn(circle))))
  const id = await writes(arjun, 'Mangoes are here', [circle])

  const phone = await browser.newPhone()
  const lines: string[] = []
  await phone.ask('Network.enable')
  phone.on('Network.webSocketFrameReceived', ({ response }: { response: { payloadData: string } }) => {
    lines.push(response.payloadData)
  })
  let opened = 0
  phone.on('Network.webSocketHandshakeResponseReceived', () => void (opened += 1))
  for (const cookie of local.cookiesOf(appa).split('; ')) {
    const [name = '', ...value] = cookie.split('=')
    const how = { path: '/', secure: true, httpOnly: true, sameSite: 'Lax' }
    await phone.ask('Network.setCookie', { url: site.origin, name, value: value.join('='), ...how })
  }
  await phone.ask('Page.navigate', { url: `${site.origin}/#${circle.id}` })
  const shown = () => inPage(phone, () => document.querySelector('#circle')?.textContent) as Promise<string>
  await vi.waitFor(async () => {
    expect(await shown()).toBe('Mangoes are here')
    expect(opened).toBe(1)
  }, 20_000)
  // Whatever the page asked when it began has been answered by then.
  await new Promise((resolve) => setTimeout(resolve, 1000))
  lines.length = asked.length = 0

  const before = performance.now()
  must(await deletePost(arjun, id))
  await vi.waitFor(
    async () => {
      expect(await shown()).toBe('')
    },
    { timeout: 2000, interval: 5 },
  )
  process.stderr.write(`From the change to the other screen: ${String(Math.round(performance.now() - before))} ms\n`)
  expect(new Set(lines)).toEqual(new Set(['ring']))
  expect(asked[0]).toMatch(/^\/v1\/me\/changes\?since=/)
  // Two flows are open, with one line for both.
  expect(opened).toBe(1)
  await phone.close()
})
