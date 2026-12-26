import type { PersonId } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { afterEach, endLinksTo, startAnew, tellNew } from '../../api/src/access/sight'
import { createLines } from '../../api/src/core/changes'
import { createFakeLive } from '../../api/src/integrations/fake'
import type { DatabasePort, LivePort, SignInPort } from '../../api/src/integrations/ports'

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

describe('a run of the Worker, which may only ask so much', () => {
  const some = (count: number) => Array.from({ length: count }, (_, i) => String(i))

  it('ends lines and rings with 500 requests together, and leaves the rest for the next minute', async () => {
    const asked = { rung: [] as string[], ended: 0 }
    const noted: string[][] = []
    const db: DatabasePort = {
      query: <Row>(sql: string, params: readonly unknown[] = []) => {
        const late = some(800).map((id) => ({ id, name: `late-${id}`, which: 'all' }))
        const waiting = some(500).map((id) => ({ personId: id, ids: [id] }))
        if (sql.includes('update change')) noted.push(params[0] as string[], params[1] as string[])
        const rows = sql.includes('from change') && sql.includes('array_agg') ? waiting : late
        return Promise.resolve((sql.trimStart().startsWith('select') ? rows : []) as Row[])
      },
      transaction: () => Promise.reject(new Error('Not here')),
    }
    const live: LivePort = {
      ring: (name) => Promise.resolve(void asked.rung.push(name)),
      hangUp: () => Promise.resolve(void (asked.ended += 1)),
      accept: () => Promise.reject(new Error('Not here')),
    }
    const report = (error: unknown) => {
      throw error
    }
    await createLines({ db, live, linkSecret: 'made-up', report }).ring('everybody')
    // Neither keeps the other from getting anywhere.
    expect([asked.ended, asked.rung.length]).toEqual([250, 250])
    // Whoever wasn't asked wasn't missed either.
    expect(noted.map((ids) => ids.length)).toEqual([250, 0])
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
