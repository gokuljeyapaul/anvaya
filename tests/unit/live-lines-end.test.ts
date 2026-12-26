import type { PersonId } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { afterEach, endLinksTo, startAnew, tellNew } from '../../api/src/access/sight'
import { createLines } from '../../api/src/core/changes'
import { createFakeLive } from '../../api/src/integrations/fake'
import type { DatabasePort, SignInPort } from '../../api/src/integrations/ports'

const SOMEBODY = '6f0c1c8e-2b7a-4c55-9d0e-1f2a3b4c5d6e' as PersonId

describe('when the database can’t say whose line it is', () => {
  const broken: DatabasePort = {
    query: () => Promise.reject(new Error('The database is away')),
    transaction: () => Promise.reject(new Error('The database is away')),
  }

  it('signing out has worked all the same', async () => {
    const ended: string[] = []
    const problems: unknown[] = []
    const signIn = {
      loginFor: () => Promise.resolve({ loginId: 'login-1' }),
      endSession: (token: string) => Promise.resolve(void ended.push(token)),
      endSessions: (loginId: string) => Promise.resolve(void ended.push(loginId)),
    } as unknown as SignInPort
    const report = (error: unknown) => void problems.push(error)
    const lines = createLines({ db: broken, live: createFakeLive(), linkSecret: 'made-up', report })
    await lines.endedWith(signIn).endSession('token-1')
    await lines.endedWith(signIn).endSessions('login-1')
    expect(ended).toEqual(['token-1', 'login-1'])
    expect(problems).toHaveLength(2)
  })
})

describe('what somebody can see', () => {
  it('changes only in a transaction, or nobody would be rung', async () => {
    const asked: string[] = []
    const inner: DatabasePort = {
      query: (sql) => Promise.resolve(void asked.push(sql)).then(() => []),
      transaction: (work) => work({ ...inner }),
    }
    const db = afterEach(inner, { ring: () => undefined, move: () => undefined })
    await expect(startAnew(db, [SOMEBODY])).rejects.toThrow('only changes in a transaction')
    await expect(tellNew(db, [SOMEBODY])).rejects.toThrow('only changes in a transaction')
    expect(() => {
      endLinksTo(db, [SOMEBODY], 'all')
    }).toThrow('only changes in a transaction')
    expect(asked).toEqual([])
    await db.transaction((tx) => tellNew(tx, [SOMEBODY]))
    expect(asked).toHaveLength(1)
  })
})
