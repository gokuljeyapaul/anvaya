import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { unstable_startWorker as startWorker } from 'wrangler'
import { inPage, openBrowser } from '../../scripts/integrate/browser.js'
import { VOICES } from '../support/made/voices'
import { temporaryFolders } from '../support/temporary'

/** The film on the teaser, with the rules for the browser that it is published with. GitHub is played here. */
const FILM = 'https://raw.githubusercontent.com/nishthara/anvaya/demos/stage-1.mp4'
const newFolder = temporaryFolders()
let running: Awaited<ReturnType<typeof startWorker>>
let browser: Awaited<ReturnType<typeof openBrowser>>
const sound = Buffer.from(VOICES['audio/mp4']?.() ?? '')

beforeAll(async () => {
  const voice = join(await newFolder(), 'voice.wav')
  await writeFile(voice, VOICES['audio/wav']?.() ?? '')
  browser = await openBrowser(voice)
  running = await startWorker({
    config: fileURLToPath(new URL('../../teaser/wrangler.jsonc', import.meta.url)),
    dev: { server: { port: 0 }, inspector: false, watch: false, logLevel: 'none' },
  })
}, 60_000)
afterAll(async () => {
  await browser.close()
  await running.dispose()
}, 60_000)

interface Asked {
  requestId: string
  request: { url: string }
}
interface Seen {
  button: boolean
  controls: boolean
  paused: boolean
  from: string
  seconds: number
  says: string
  /** Whether the title and the whole player are on the screen. */
  whole: boolean
}

/** The page as a visitor has it. `films` answers for GitHub, each time the film is asked for. */
async function visits(films: number[], hash = '#demos', [width, height] = [1280, 720]) {
  const phone = await browser.newPhone()
  const asked: string[] = []
  await phone.ask('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 })
  await phone.ask('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] })
  phone.on('Fetch.requestPaused', ({ requestId, request }: Asked) => {
    asked.push(request.url)
    const responseCode = request.url === FILM ? (films.shift() ?? 500) : 404
    void phone.ask('Fetch.fulfillRequest', {
      requestId,
      responseCode,
      // What GitHub says about any file.
      responseHeaders: [
        { name: 'access-control-allow-origin', value: '*' },
        { name: 'content-type', value: 'application/octet-stream' },
        { name: 'x-content-type-options', value: 'nosniff' },
      ],
      body: responseCode === 200 ? sound.toString('base64') : '',
    })
  })
  const { port } = await running.url
  await phone.ask('Page.navigate', { url: `http://localhost:${port}/${hash}` })
  const see = () =>
    inPage(phone, () => {
      const [button, says, title, player] = ['#demo-play', '#demo-says', '#demo-day-1 h3', '.demo-screen'].map((one) =>
        document.querySelector<HTMLElement>(one),
      )
      const video = document.querySelector('video')
      if (!video || !button || !says || !title || !player) throw new Error('The page isn’t there yet')
      return {
        button: button.offsetParent !== null,
        controls: video.controls && video.offsetParent !== null,
        paused: video.paused,
        from: video.src.split(':')[0],
        seconds: video.duration,
        says: says.textContent,
        whole: title.getBoundingClientRect().top >= 0 && player.getBoundingClientRect().bottom <= innerHeight,
      }
    }) as Promise<Seen>
  await vi.waitFor(async () => {
    expect((await see()).button).toBe(true)
  }, 20_000)
  const press = () =>
    phone.ask('Runtime.evaluate', { expression: `document.querySelector('#demo-play').click()`, userGesture: true })
  return { see, press, films: () => asked.filter((url) => url === FILM).length, leave: () => phone.close() }
}

it('fetches the film on the tap and not before, and then plays it', async () => {
  const visitor = await visits([200])
  expect(visitor.films()).toBe(0)
  await visitor.press()
  await vi.waitFor(async () => {
    const seen = await visitor.see()
    expect(seen).toMatchObject({ button: false, controls: true, from: 'blob' })
    expect(seen.seconds).toBeGreaterThan(0)
  }, 20_000)
  expect(visitor.films()).toBe(1)
  await visitor.leave()
})

it('says so when the film doesn’t come, and lets you try again', async () => {
  const visitor = await visits([503, 200])
  await visitor.press()
  await vi.waitFor(async () => {
    expect(await visitor.see()).toMatchObject({ button: true, says: expect.stringContaining('didn’t come') as string })
  }, 20_000)
  await visitor.press()
  await vi.waitFor(async () => {
    expect(await visitor.see()).toMatchObject({ button: false, controls: true, says: '' })
  }, 20_000)
  await visitor.leave()
})

it.each([
  [1280, 720],
  [390, 844],
])('shows the whole player to whoever has its own address, and never starts it: %i × %i', async (width, height) => {
  const visitor = await visits([200], '#demo-day-1', [width, height])
  await vi.waitFor(async () => {
    expect([visitor.films(), (await visitor.see()).whole]).toEqual([1, true])
  }, 20_000)
  // Letters and pictures above it have come by now, and may not have pushed it away.
  await new Promise((resolve) => setTimeout(resolve, 1500))
  expect(await visitor.see()).toMatchObject({ whole: true, button: true, paused: true, says: '' })
  await visitor.press()
  await vi.waitFor(async () => {
    expect(await visitor.see()).toMatchObject({ button: false, controls: true, from: 'blob' })
  }, 20_000)
  expect(visitor.films()).toBe(1)
  await visitor.leave()
})
