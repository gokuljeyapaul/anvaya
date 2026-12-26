import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeAll, expect, it } from 'vitest'
import { startsLocally, watchTerminal } from '../support/local'
import { arjunStartsACircle, must } from '../support/people'
import type { Tab } from './support/chrome'
import { startsChrome } from './support/chrome'
import { freePort, startDesign } from './support/design'
import { asksAnswersListens } from './support/play'
import { holdsPhone } from './support/steps'

/** Which design to play. */
const { DESIGN = 'web-grey', PHOTOS } = process.env
/** Its microphone hears a beep, and nobody has to allow it. */
const FAKE_MICROPHONE = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio']

const start = startsLocally()
const startChrome = startsChrome()
let origin = ''
let tabs: Tab[] = []
let family: Awaited<ReturnType<typeof arjunStartsACircle>>

beforeAll(async () => {
  watchTerminal()
  const port = await freePort()
  origin = `http://localhost:${String(port)}`
  const local = await start({ DATABASE: 'memory', FILES: 'memory', WEB_ORIGIN: origin })
  await startDesign(DESIGN, port, local.url())
  family = await arjunStartsACircle(local)
  tabs = [await startChrome(...FAKE_MICROPHONE), await startChrome(...FAKE_MICROPHONE)]
}, 90_000)

it('Arjun asks, Appa answers in another browser, and Arjun listens', async () => {
  const [his, appas] = tabs
  if (!his || !appas) throw new Error('A browser is missing')
  const [arjun, appa] = [await holdsPhone(his), await holdsPhone(appas)]
  if (PHOTOS) await mkdir(PHOTOS, { recursive: true })
  let n = 0
  const told = async (who: string, what: string) => {
    n += 1
    const file = `${String(n).padStart(2, '0')} ${who} ${what}.png`.replaceAll(/[ ,]+/g, '-')
    if (PHOTOS) await (who === 'Appa' ? appa : arjun).photo(join(PHOTOS, file))
  }
  await asksAnswersListens({ origin, arjun, appa, told })

  // It isn't only drawn: the backend has a story by Appa, that Arjun has said is his.
  const { items } = must(await family.arjun('seeThreads', { circleId: family.circle.id }))
  const [asked] = items
  if (!asked) throw new Error('The question never arrived')
  const { turns } = must(await family.arjun('seeThread', { threadId: asked.id }))
  expect(turns).toMatchObject([
    { kind: 'question', hasAudio: true },
    { kind: 'story', hasAudio: true, speakerConfirmed: true },
  ])
}, 180_000)
