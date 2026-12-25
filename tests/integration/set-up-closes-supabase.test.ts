import { describe, expect, it } from 'vitest'
import { settingUp, SLOW, written } from '../support/set-up'

/** Whoever opens an account at Supabase directly keeps the owner of that email from ever opening one here. */
describe('nobody but Anvaya opens accounts at Supabase', () => {
  const { setUp } = settingUp()
  const said = (status: number, body: unknown = {}) => ({ supabaseSays: { status, body } })

  it(
    'setting up asks Supabase itself, before anything else is changed',
    async () => {
      const { code, output, asked } = await setUp()
      expect(code, output).toBe(0)
      const at = asked.findIndex(({ path }) => path === '/auth/v1/settings')
      expect(at).toBeGreaterThanOrEqual(0)
      expect(written(asked.slice(0, at))).toEqual([])
    },
    SLOW,
  )

  it.each([
    ['anybody can sign up', said(200, { disable_signup: false }), /Allow new users to sign up/],
    ['Supabase doesn’t say', said(200, {}), /Allow new users to sign up/],
    ['the key is not the right one', { supabaseKey: 'another-key' }, /SUPABASE_SECRET_KEY/],
    ['Supabase has trouble', said(500), /Supabase/],
    ['nobody answers', said(0), /Supabase/],
  ])(
    'setting up stops, says so and changes nothing when %s',
    async (_what, known, says) => {
      const { code, output, asked } = await setUp(known)
      expect(code).not.toBe(0)
      expect(output).toMatch(says)
      expect(written(asked)).toEqual([])
    },
    SLOW,
  )
})
