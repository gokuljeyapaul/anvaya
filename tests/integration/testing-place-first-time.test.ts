import { PGlite } from '@electric-sql/pglite'
import { beforeEach, describe, expect, it } from 'vitest'
import { makeCertificate } from '../support/certificates'
import { forgetMark, opensPlaces } from '../support/places'
import type { APlace } from '../support/places'
import type { Settings } from '../support/providers'

const SLOW = 90_000
const SET_UP = ['testing', 'set-up']
const open = opensPlaces()

/** What somebody easily gets wrong when they save the seven, and how they hear what to change. */
describe('the first time in the place for testing', () => {
  const db = new PGlite()
  let place: APlace

  beforeEach(async () => {
    place = await open(db)
    await forgetMark(db)
  }, SLOW)

  async function says(more: Settings, why: RegExp) {
    const { code, said } = await place.run(SET_UP, more)
    expect(code, said).toBe(1)
    expect(said).toMatch(why)
    // Somebody who has to try again and again still has every run of the day.
    expect((await db.query(`select to_regclass('building.live_test') as there`)).rows).toEqual([{ there: null }])
    for (const value of Object.values(more)) if (value) expect(said).not.toContain(value.trim())
  }
  const saved = (name: string) => place.settings[name] ?? ''

  it(
    'nothing is wrong with a bucket at the end of R2_ENDPOINT, or a certificate from Windows',
    async () => {
      const { code, said } = await place.run(SET_UP, {
        R2_ENDPOINT: `${saved('R2_ENDPOINT')}/${saved('R2_BUCKET')}`,
        DATABASE_CA: saved('DATABASE_CA').replaceAll('\n', '\r\n'),
      })
      expect(code, said).toBe(0)
    },
    SLOW,
  )

  it.each<[string, (ca: string) => string]>([
    ['without its line breaks', (ca) => ca.replaceAll('\n', ' ')],
    ['with line breaks written out', (ca) => ca.replaceAll('\n', '\\n')],
    ['without its first and last line', (ca) => ca.split('\n').slice(1, -2).join('\n')],
    ['cut short', (ca) => ca.slice(0, 200)],
    ['of another project', () => makeCertificate('localhost').cert],
  ])(
    'the certificate was saved %s',
    async (_how, changed) => {
      await says({ DATABASE_CA: changed(saved('DATABASE_CA')) }, /Change DATABASE_CA/)
    },
    SLOW,
  )

  it.each([
    ['[YOUR-PASSWORD]', /\[YOUR-PASSWORD\]/],
    ['another', /password in DATABASE_URL/],
    ['with#these/two', /only letters and digits/],
    ['with%zz', /only letters and digits/],
  ])(
    'the password in DATABASE_URL is %s',
    async (password, why) => {
      await says({ DATABASE_URL: place.pooler.url('', password) }, why)
    },
    SLOW,
  )

  it.each([
    ['https://madeupproject.supabase.co/rest/v1/', /SUPABASE_URL must be https, then yourproject/],
    ['https://supabase.com/dashboard/project/madeupproject', /SUPABASE_URL must be https, then yourproject/],
  ])(
    'SUPABASE_URL is %s',
    async (SUPABASE_URL, why) => {
      await says({ SUPABASE_URL }, why)
    },
    SLOW,
  )

  it.each([
    [401, /R2_ACCESS_KEY_ID.*anvaya-staging/],
    [403, /R2_ACCESS_KEY_ID.*anvaya-staging/],
    [404, /bucket called exactly anvaya-staging/],
  ])(
    'R2 answers %i',
    async (status, why) => {
      place.r2.answers.set('list', () => new Response('raman/tooth', { status }))
      await says({}, why)
    },
    SLOW,
  )

  it(
    'a key was saved with a line break or is of another place, and that is heard before a run is counted',
    async () => {
      const wrong: [Settings, RegExp][] = [
        [{ R2_ACCESS_KEY_ID: `${saved('R2_ACCESS_KEY_ID')}\n${saved('R2_ACCESS_KEY_ID')}` }, /R2_ACCESS_KEY_ID/],
        [{ R2_SECRET_ACCESS_KEY: `${saved('R2_SECRET_ACCESS_KEY')}x` }, /R2_SECRET_ACCESS_KEY/],
        [{ SUPABASE_SECRET_KEY: 'sb_publishable_of_another' }, /SUPABASE_SECRET_KEY.*sb_secret_/],
      ]
      for (const [more, why] of wrong) await says(more, why)
      expect((await place.run(SET_UP)).code).toBe(0)
      await db.exec('drop table building.live_test')
      // Now it has its mark, so it is known.
      for (const [more, why] of wrong) await says(more, why)
    },
    SLOW,
  )

  it(
    'the key for files may only read',
    async () => {
      place.r2.answers.set('put', () => new Response('raman/tooth', { status: 403 }))
      await says({}, /Object Read & Write/)
    },
    SLOW,
  )
})
