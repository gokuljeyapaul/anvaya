import { createAnvaya } from '../../../api/src/anvaya'
import { createFakeAi, createFakeEmail, createFakeSignIn } from '../../../api/src/integrations/fake'
import type { FakeAi, FakeEmail } from '../../../api/src/integrations/fake'
import type { Call } from '../../../web/src/api/client'
import { WEB_ORIGIN } from '../../support/api'
import { openBrowser } from '../../support/browser'
import { giveJudge } from '../../support/judge'
import { createStorage } from '../../support/storage'
import type { Storage } from '../../support/storage'
import type { RealDatabase } from './database'

export interface Server {
  browser: (linkUrl?: string) => Call
  tick: () => Promise<void>
  settle: () => Promise<void>
}

export interface Outside {
  ai: FakeAi
  email: FakeEmail
  files: Storage
  problems: unknown[]
  /** One more copy of the backend. They share everything outside it, as copies of a Worker do. */
  startServer: (settings?: { dailyLimitPaise?: number; circlePeopleMax?: number; circleCoreMax?: number }) => Server
}

export function createOutside({ port }: Pick<RealDatabase, 'port'>): Outside {
  const [ai, email, files] = [createFakeAi(), createFakeEmail(), createStorage()]
  giveJudge(ai)
  const signIn = createFakeSignIn()
  const problems: unknown[] = []

  return {
    ai,
    email,
    files,
    problems,
    startServer(limits = {}) {
      const working: Promise<void>[] = []
      const { app, tick } = createAnvaya(
        { database: port, signIn, files, ai, email },
        {
          dailyLimitPaise: 7500,
          ...limits,
          webOrigin: WEB_ORIGIN,
          report: (error) => problems.push(error),
          background: (work) => working.push(work),
        },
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
