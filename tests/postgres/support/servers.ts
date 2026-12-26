import { createAnvaya } from '../../../api/src/anvaya'
import {
  createFakeAi,
  createFakeCopies,
  createFakeEmail,
  createFakeSafety,
  createFakeSignIn,
} from '../../../api/src/integrations/fake'
import type { FakeAi, FakeEmail, FakeSafety } from '../../../api/src/integrations/fake'
import type { LivePort, SignInPort } from '../../../api/src/integrations/ports'
import type { Call } from '../../../web/src/api/client'
import { WEB_ORIGIN } from '../../support/api'
import { openBrowser } from '../../support/browser'
import { giveHelper } from '../../support/helper'
import { giveJudge } from '../../support/judge'
import { LINK_SECRET } from '../../support/live'
import { createStorage } from '../../support/storage'
import type { Storage } from '../../support/storage'
import type { WorldOptions } from '../../support/world'
import type { RealDatabase } from './database'

export interface Server {
  /** Everybody is at an address of their own unless a test says where. */
  browser: (linkUrl?: string, address?: string) => Call
  tick: () => Promise<void>
  settle: () => Promise<void>
}

type Limits = { admins?: string[] } & Pick<
  WorldOptions,
  | 'dailySharePaise'
  | 'mediaDailyFilesMax'
  | 'dailyLimitPaise'
  | 'newAccountsDailyMax'
  | 'helperDailyMax'
  | 'circlePeopleMax'
  | 'circleCoreMax'
  | 'circlesPerPersonMax'
  | 'tales'
  | 'safetyWaitMs'
  | 'shareWaitMinutes'
  | 'safetyDailyLimitPaise'
  | 'safetyPersonDailyPaise'
>

export interface Outside {
  ai: FakeAi
  helper: ReturnType<typeof giveHelper>
  safety: FakeSafety
  email: FakeEmail
  files: Storage
  problems: unknown[]
  /**
   * Waits for all that any server still does, also for a request nobody waited for.
   * Tables emptied under it would cut it off, or meet it in a deadlock.
   */
  settle: () => Promise<void>
  /** One more copy of the backend. They share everything outside it, as copies of a Worker do. */
  startServer: (
    settings?: Limits & {
      /** Otherwise links are shown to whoever invites. */
      sendsEmail?: boolean
      /** Otherwise there are no live lines, and screens ask often. */
      live?: LivePort
    },
  ) => Server
}

let homes = 0
/** So that one test never uses up the new accounts of another, which share its database. */
function nextAddress(): string {
  homes += 1
  return `198.18.${String(homes >> 8)}.${String(homes & 255)}`
}

export function createOutside({ port }: Pick<RealDatabase, 'port'>, signIn: SignInPort = createFakeSignIn()): Outside {
  const [ai, email, files] = [createFakeAi(), createFakeEmail(), createStorage()]
  const [safety, copies] = [createFakeSafety(), createFakeCopies(files)]
  giveJudge(ai)
  const helper = giveHelper(ai)
  const problems: unknown[] = []
  const begun = new Set<Promise<unknown>>()
  function begins<Work extends Promise<unknown>>(work: Work): Work {
    const ends = () => begun.delete(work)
    begun.add(work)
    work.then(ends, ends)
    return work
  }

  return {
    ai,
    helper,
    safety,
    email,
    files,
    problems,
    async settle() {
      while (begun.size > 0) await Promise.all(begun)
    },
    startServer({ sendsEmail = true, live, ...limits } = {}) {
      const working: Promise<void>[] = []
      const settings = {
        dailyLimitPaise: 7500,
        shareWaitMinutes: 0,
        // Enough for the look at half an hour. A test about that money sets its own.
        safetyDailyLimitPaise: 100_000,
        safetyPersonDailyPaise: 100_000,
        dailySharePaise: limits.dailyLimitPaise ?? 7500,
        messageMostSeconds: 3600,
        storyMostSeconds: 3600,
        ...limits,
        webOrigin: WEB_ORIGIN,
        linkSecret: LINK_SECRET,
        report: (error: unknown) => problems.push(error),
        background: (work: Promise<void>) => working.push(begins(work)),
      }
      // Held by a name, so that what isn't used yet still compiles.
      const outward = { email: sendsEmail ? email : null, live: live ?? null }
      const ports = { database: port, signIn, files, ai, safety, copies, ...outward }
      const { app, tick } = createAnvaya(ports, settings)
      return {
        browser: (linkUrl, address = nextAddress()) => {
          const send = (request: Request) => {
            request.headers.set('cf-connecting-ip', address)
            return begins(Promise.resolve(app.request(request)))
          }
          return openBrowser({ send, linkUrl }).call
        },
        tick: () => begins(tick()),
        async settle() {
          while (working.length > 0) await Promise.all(working.splice(0))
        },
      }
    },
  }
}
