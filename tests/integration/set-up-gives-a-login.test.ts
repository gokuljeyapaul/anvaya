import { describe, expect, it } from 'vitest'
import { PASSWORD, settingUp, SLOW } from '../support/set-up'

/** What becomes of this login on a real Postgres is in tests/postgres/the-apps-own-login.test.ts. */
describe('setting up', () => {
  const { run, setUp, saved } = settingUp()

  it(
    'gives the app a login of its own, with a new password that nobody is ever shown',
    async () => {
      const first = await setUp()
      expect(first.code, first.output).toBe(0)
      const again = await run(saved())
      expect(again.code, again.output).toBe(0)
      expect(again.told, 'psql').toHaveLength(2)
      for (const { sql, env } of again.told) {
        expect(sql).toMatch(/anvaya_app/)
        // The database may write down whatever it is told, so it is told only what a password leaves behind.
        expect(sql).toMatch(/SCRAM-SHA-256\$/)
        for (const password of again.made) expect(sql).not.toContain(password)
        expect(sql).not.toContain(PASSWORD)
        // The owner's password goes only to a database that shows Supabase's certificate.
        expect(env).toMatchObject({ PGPASSWORD: PASSWORD, PGSSLMODE: 'verify-full' })
        expect(env.PGSSLROOTCERT).toBeTruthy()
      }
      const [one = '', other = ''] = [...new Set(again.made)]
      expect(new Set(again.made).size).toBe(2)
      for (const password of [one, other]) {
        expect(password.length).toBeGreaterThanOrEqual(32)
        expect(password).not.toBe(PASSWORD)
      }
    },
    SLOW,
  )

  it(
    'changes no password before everything else is ready, because the live app still uses the old one',
    async () => {
      expect((await setUp({ pendingFor: 1_000_000 })).told).toEqual([])
      expect((await setUp({ token: 'another-token' })).told).toEqual([])
      expect((await setUp({}, { DATABASE_CA: 'not a certificate' })).told).toEqual([])
    },
    SLOW,
  )

  it(
    'goes no further when the database does not do as it is told',
    async () => {
      const { code, output, did } = await setUp({ psqlFails: true })
      expect(code).not.toBe(0)
      expect(output).toMatch(/database/)
      expect(did('POST', /configs/)).toEqual([])
    },
    SLOW,
  )
})
