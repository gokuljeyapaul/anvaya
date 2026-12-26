import { expect, it } from 'vitest'
import { DatabaseFailed } from '../../api/src/integrations/supabase'
import { farSentence, whatToChange } from '../../api/src/what-to-change'

const failed = (code: string) => new DatabaseFailed(Object.assign(new Error('postgres.madeupproject'), { code }))
const POOLER = 'postgresql://postgres.madeupproject:pw@aws-0-us-east-1.pooler.supabase.com:6543/postgres'
const DIRECT = 'postgresql://postgres:pw@db.madeupproject.supabase.co:5432/postgres'

it.each([
  ['ENETUNREACH', DIRECT, /Transaction pooler/],
  ['ENOTFOUND', DIRECT, /Transaction pooler/],
  ['ENOTFOUND', POOLER, /copy .*again/i],
  // The pooler there doesn't know this project.
  ['XX000', POOLER, /copy .*again/i],
  ['28P01', POOLER, /password/],
  ['CERT_HAS_EXPIRED', POOLER, /DATABASE_CA/],
])('after %s it says what to change, and never a value', (code, DATABASE_URL, why) => {
  const said = whatToChange(failed(code), { DATABASE_URL, DATABASE_CA: '' })
  expect(said).toMatch(why)
  expect(said).not.toMatch(/madeup|aws-0|pw/)
})

it('says nothing about what no setting can change', () => {
  for (const error of [failed('23505'), new Error('raman'), null]) {
    expect(whatToChange(error, { DATABASE_URL: POOLER })).toBeNull()
  }
})

it('says when the database is too far away for the journeys', () => {
  expect(farSentence([2, 3, 900])).toBeNull()
  expect(farSentence([230, 210, 250])).toMatch(/230 ms.*North Virginia/)
})
