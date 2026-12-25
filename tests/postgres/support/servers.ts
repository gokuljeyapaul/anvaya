import { createAnvaya } from '../../../api/src/anvaya'
import { createFakeAi, createFakeEmail, createFakeSignIn } from '../../../api/src/integrations/fake'
import type { FakeAi, FakeEmail } from '../../../api/src/integrations/fake'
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
  browser: (linkUrl?: string) => Call
  tick: () => Promise<void>
  settle: () => Promise<void>
}

type Limits = Pick<WorldOptions, 'dailyLimitPaise' | 'helperDailyMax' | 'circlePeopleMax' | 'circleCoreMax' | 'tales'>

export interface Outside {
  ai: FakeAi
  helper: ReturnType<typeof giveHelper>
  email: FakeEmail
  files: Storage
  problems: unknown[]
  /** One more copy of the backend. They share everything outside it, as copies of a Worker do. */
  startServer: (
    settings?: Limits & {
      /** Otherwise links are shown to whoever invites. */
      sendsEmail?: boolean
    },
  ) => Server
}

export function createOutside({ port }: Pick<RealDatabase, 'port'>): Outside {
  const [ai, email, files] = [createFakeAi(), createFakeEmail(), createStorage()]
  giveJudge(ai)
  const helper = giveHelper(ai)
  const signIn = createFakeSignIn()
  const problems: unknown[] = []

  return {
    ai,
    helper,
    email,
    files,
    problems,
    startServer({ sendsEmail = true, ...limits } = {}) {
      const working: Promise<void>[] = []
      const settings = {
        dailyLimitPaise: 7500,
        ...limits,
        webOrigin: WEB_ORIGIN,
        linkSecret: LINK_SECRET,
        report: (error: unknown) => problems.push(error),
        background: (work: Promise<void>) => working.push(work),
      }
      const { app, tick } = createAnvaya(
        { database: port, signIn, files, ai, email: sendsEmail ? email : null },
        settings,
      )
      return {
        browser: (linkUrl) => openBrowser({ send: (request) => app.request(request), linkUrl }).call,
        tick,
        async settle() {
          while (working.length > 0) await Promise.all(working.splice(0))
        },
      }
    },
  }
}
