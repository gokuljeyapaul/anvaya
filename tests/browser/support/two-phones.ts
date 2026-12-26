import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeAll } from 'vitest'
import type { RequestInput } from '@anvaya/shared'
import { must } from '../../support/people'
import { startsLocally, watchTerminal } from '../../support/local'
import { startsChrome } from './chrome'
import type { Tab } from './chrome'
import { freePort, startDesign } from './design'
import type { Told } from './play'
import { holdsPhone } from './steps'
import type { Person } from './steps'

/** Which design to play. */
const { DESIGN = 'web-grey', PHOTOS, APP_LANGUAGE } = process.env
/** With APP_LANGUAGE=en-XA every word is 40% longer, to see what doesn't fit. */
const KEEPS_LANGUAGE = `localStorage.setItem('anvaya.language', ${JSON.stringify(APP_LANGUAGE ?? '')})`
/** Its microphone hears a beep, and nobody has to allow it. */
const FAKE_MICROPHONE = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio']

type NewAccount = RequestInput<'signUp'>

interface Phone extends Person {
  tab: Tab
}
export interface Played {
  origin: string
  local: Awaited<ReturnType<ReturnType<typeof startsLocally>>>
  arjun: Phone
  other: Phone
  /** Everything printed so far, as emails are. */
  printed: () => string
  /** With PHOTOS=folder, a picture of each step goes there. */
  told: Told
}

/**
 * One design with its own API and an empty database, and two people with a phone each. Ask for it inside a test. With
 * `admin`, somebody with that account is there already, and the settings name them.
 */
export function playsWithTwoPhones(name: string, { admin }: { admin?: NewAccount } = {}): () => Played {
  const start = startsLocally()
  const startChrome = startsChrome()
  let played: Played | null = null

  beforeAll(async () => {
    const printed = watchTerminal()
    const port = await freePort()
    const origin = `http://localhost:${String(port)}`
    const kept = admin ? 'folder' : 'memory'
    const local = await start({ DATABASE: kept, FILES: kept, WEB_ORIGIN: origin })
    // The settings name them by an id, which they have only once they signed up.
    if (admin) await local.restart({ ADMINS: must(await local.browser()('signUp', admin)).id })
    await startDesign(DESIGN, port, local.url())
    const phone = async (): Promise<Phone> => {
      const tab = await startChrome(...FAKE_MICROPHONE)
      if (APP_LANGUAGE) {
        await tab.ask('Page.enable')
        await tab.ask('Page.addScriptToEvaluateOnNewDocument', { source: KEEPS_LANGUAGE })
      }
      return { tab, ...(await holdsPhone(tab)) }
    }
    const [arjun, other] = [await phone(), await phone()]
    if (PHOTOS) await mkdir(PHOTOS, { recursive: true })
    let n = 0
    const told: Told = async (who, what) => {
      n += 1
      const file = `${name} ${String(n).padStart(2, '0')} ${who} ${what}.png`.replaceAll(/[ ,]+/g, '-')
      if (PHOTOS) await (who === 'Arjun' ? arjun : other).photo(join(PHOTOS, file))
    }
    played = { printed, origin, local, arjun, other, told }
  }, 90_000)

  return () => {
    if (!played) throw new Error('Nothing has started yet')
    return played
  }
}
