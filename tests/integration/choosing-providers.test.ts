import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { readChoices } from '../../api/src/choices'
import { openProviders, refusalOf } from '../support/providers'
import { R2_SETTINGS } from '../support/r2'
import { SECRETS } from '../support/sarvam'
import { SUPABASE_SETTINGS } from '../support/supabase'
import { temporaryFolders } from '../support/temporary'

/** All live but for email, so what is refused below is refused for one reason more. */
const LIVE = {
  APP_ENV: 'live',
  DATABASE: 'supabase',
  FILES: 'r2',
  SIGN_IN: 'supabase',
  AI: 'sarvam',
  AI_PAGES_KEPT_BY_SARVAM: 'accepted',
  ...SECRETS,
}

const REAL = { DATABASE: 'supabase', FILES: 'r2', SIGN_IN: 'supabase' }
const { R2_BUCKET, ...R2_KEYS } = R2_SETTINGS
/** Everything the real services need to know. */
const CONNECTED = {
  DATABASE_URL: 'postgresql://postgres.madeupproject:not-a-password@pooler.example.com:6543/postgres',
  ...R2_KEYS,
  ...SUPABASE_SETTINGS,
}

describe('choosing who does each job', () => {
  const open = openProviders()
  const newFolder = temporaryFolders()

  it.each([
    ['DATABASE', 'mysql', ['memory', 'folder', 'supabase']],
    ['FILES', 'disk', ['memory', 'folder', 'r2']],
    ['SIGN_IN', 'nobody', ['rehearsal', 'supabase']],
    ['EMAIL', 'post', ['rehearsal', 'off', 'resend']],
    ['APP_ENV', 'production', ['building', 'live']],
    ['DATABASE', 'constructor', ['memory', 'folder', 'supabase']],
  ])('refuses %s=%s, and says what it could be', async (setting, name, choices) => {
    const refusal = await refusalOf(open, { [setting]: name })
    for (const part of [`${setting}=${name}`, ...choices]) expect(refusal).toContain(part)
  })

  it.each(Object.keys(CONNECTED))('refuses to start without %s, and shows nothing of the others', async (missing) => {
    for (const nothing of [undefined, '']) {
      const refusal = await refusalOf(open, { ...REAL, R2_BUCKET, ...CONNECTED, [missing]: nothing })
      expect(refusal).toContain(missing)
      for (const [name, value] of Object.entries(CONNECTED)) {
        expect(refusal).not.toContain(value)
        if (name !== missing) expect(refusal).not.toMatch(new RegExp(`\\b${name}\\b`))
      }
    }
  })

  it.each([
    ['DATABASE_URL', 'coconut-husk-1974'],
    ['DATABASE_URL', 'https://db.example.com/coconut-husk-1974'],
    ['R2_ENDPOINT', 'coconut-husk-1974'],
    ['R2_ENDPOINT', 'http://coconut-husk-1974.r2.cloudflarestorage.com'],
    ['SUPABASE_URL', 'coconut-husk-1974'],
    ['SUPABASE_URL', 'http://coconut-husk-1974.supabase.co'],
  ])('refuses a %s that is no use, or would send secrets where all can read them', async (setting, value) => {
    const refusal = await refusalOf(open, { ...REAL, R2_BUCKET, ...CONNECTED, [setting]: value })
    expect(refusal).toContain(setting)
    expect(refusal).not.toContain('coconut-husk')
  })

  it.each([
    ['folder', 'memory'],
    ['memory', 'folder'],
    ['supabase', 'memory'],
    ['folder', 'r2'],
  ])('refuses DATABASE=%s with FILES=%s, because half of every story would vanish', async (database, files) => {
    const refusal = await refusalOf(open, {
      ...CONNECTED,
      DATABASE: database,
      FILES: files,
      DATA_FOLDER: await newFolder(),
    })
    expect(refusal).toContain(`DATABASE=${database}`)
    expect(refusal).toContain(`FILES=${files}`)
  })

  it('refuses to let anybody in without a password where a real database is', async () => {
    const refusal = await refusalOf(open, { ...REAL, R2_BUCKET, ...CONNECTED, SIGN_IN: 'rehearsal' })
    for (const part of ['SIGN_IN=rehearsal', 'DATABASE=supabase']) expect(refusal).toContain(part)
  })

  it('still refuses a wrong choice of AI', async () => {
    expect(await refusalOf(open, { AI: 'nobody' })).toContain('AI=nobody is not a provider')
  })

  describe('when it is live', () => {
    it.each([
      ['DATABASE', 'memory'],
      ['DATABASE', 'folder'],
      ['FILES', 'memory'],
      ['FILES', 'folder'],
      ['SIGN_IN', 'rehearsal'],
      ['EMAIL', 'rehearsal'],
      ['AI', 'rehearsal'],
      ['AI_STORY', 'ollama'],
      ['AI_VOICE', 'rehearsal'],
      ['AI_JUDGE', 'rehearsal'],
    ])('refuses %s=%s by name, and blames nothing that is fine', async (setting, name) => {
      const ollama = { OLLAMA_API_KEY: 'a-secret-key', OLLAMA_MODEL: 'some-model' }
      const refusal = await refusalOf(open, { ...LIVE, ...ollama, [setting]: name })
      expect(refusal).toContain(`${setting}=${name}`)
      expect(refusal).toContain('live')
      for (const fine of ['AI=sarvam', 'FILES=r2', 'SIGN_IN=supabase']) expect(refusal).not.toContain(fine)
      for (const secret of Object.values(SECRETS)) expect(refusal).not.toContain(secret)
    })

    it.each([undefined, ''])('never falls back to pretending when nothing is chosen: %j', async (nothing) => {
      const jobs = { DATABASE: nothing, FILES: nothing, SIGN_IN: nothing, EMAIL: nothing, AI: nothing }
      const refusal = await refusalOf(open, { ...LIVE, ...jobs })
      expect(refusal).toContain('live')
      for (const setting of Object.keys(jobs)) expect(refusal).toContain(setting)
    })
  })

  it('sending no email is a choice, live too, but never what happens when nobody chose', () => {
    expect(() => readChoices({ ...LIVE, EMAIL: 'off' })).not.toThrow()
    expect(() => readChoices(LIVE)).toThrow('EMAIL')
  })

  // Sarvam keeps every page it reads for up to 45 days, and has no way to delete one.
  describe('sending pages to Sarvam', () => {
    const TOLD = 'AI_PAGES_KEPT_BY_SARVAM'

    it.each([undefined, '', 'yes', 'true', 'Accepted', 'accepted '])(
      'is refused in the live app until the family has been told: %j',
      async (answer) => {
        for (const chosen of [{}, { AI: 'rehearsal', AI_PAGES: 'sarvam' }]) {
          const refusal = await refusalOf(open, { ...LIVE, ...chosen, [TOLD]: answer })
          for (const part of [`${TOLD}=accepted`, 'AI_PAGES=off', '45 days', 'live']) expect(refusal).toContain(part)
          for (const secret of Object.values(SECRETS)) expect(refusal).not.toContain(secret)
        }
      },
    )

    it('is not blamed once the family has been told, or when somebody else would read them', async () => {
      expect(await refusalOf(open, LIVE)).not.toContain(TOLD)
      const pretending = await refusalOf(open, { ...LIVE, AI_PAGES: 'rehearsal', [TOLD]: undefined })
      expect(pretending).toContain('AI_PAGES=rehearsal')
      expect(pretending).not.toContain(TOLD)
    })

    it('can be switched off, live or not, and then nobody needs to be told', async () => {
      const refusal = await refusalOf(open, { ...LIVE, AI_PAGES: 'off', [TOLD]: undefined })
      expect(refusal).toContain('EMAIL')
      expect(refusal).not.toContain('AI_PAGES')
      expect(() => readChoices({ AI_PAGES: 'off' })).not.toThrow()
    })

    it.each(['AI', 'AI_STORY', 'AI_DICTATION'])(
      'is the only job that can be off, so %s=off is refused',
      async (job) => {
        const refusal = await refusalOf(open, { [job]: 'off' })
        expect(refusal).toContain(`${job}=off is not a provider`)
      },
    )

    it('needs no such answer while building, where every page is made up', () => {
      expect(() => readChoices({ ...SECRETS, AI_PAGES: 'sarvam' })).not.toThrow()
    })
  })
})

it('the folder used for building is ignored by git', () => {
  const ignored = () => execFileSync('git', ['check-ignore', '.data/anything'], { encoding: 'utf8' }).trim()
  expect(ignored).not.toThrow()
})
