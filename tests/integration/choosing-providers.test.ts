import { execFileSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { openProviders, refusalOf } from '../support/providers'
import { SECRETS } from '../support/sarvam'
import { temporaryFolders } from '../support/temporary'

/** As close to the real thing as settings can get. Email has no live provider yet. */
const LIVE = { APP_ENV: 'live', DATABASE: 'supabase', FILES: 'r2', SIGN_IN: 'supabase', AI: 'sarvam', ...SECRETS }

describe('choosing who does each job', () => {
  const open = openProviders()
  const newFolder = temporaryFolders()

  it.each([
    ['DATABASE', 'mysql', ['memory', 'folder', 'supabase']],
    ['FILES', 'disk', ['memory', 'folder', 'r2']],
    ['SIGN_IN', 'nobody', ['rehearsal', 'supabase']],
    ['EMAIL', 'post', ['rehearsal']],
    ['APP_ENV', 'production', ['building', 'live']],
    ['DATABASE', 'constructor', ['memory', 'folder', 'supabase']],
  ])('refuses %s=%s, and says what it could be', async (setting, name, choices) => {
    const refusal = await refusalOf(open, { [setting]: name })
    for (const part of [`${setting}=${name}`, ...choices]) expect(refusal).toContain(part)
  })

  it.each([
    ['DATABASE', 'supabase'],
    ['FILES', 'r2'],
    ['SIGN_IN', 'supabase'],
  ])('says that %s=%s is not connected yet', async (setting, name) => {
    const refusal = await refusalOf(open, { [setting]: name })
    expect(refusal).toContain(`${setting}=${name}`)
    expect(refusal).toContain('not connected yet')
  })

  it.each([
    ['folder', 'memory'],
    ['memory', 'folder'],
  ])('refuses DATABASE=%s with FILES=%s, because half of every story would vanish', async (database, files) => {
    const refusal = await refusalOf(open, { DATABASE: database, FILES: files, DATA_FOLDER: await newFolder() })
    expect(refusal).toContain(`DATABASE=${database}`)
    expect(refusal).toContain(`FILES=${files}`)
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
})

it('the folder used for building is ignored by git', () => {
  const ignored = () => execFileSync('git', ['check-ignore', '.data/anything'], { encoding: 'utf8' }).trim()
  expect(ignored).not.toThrow()
})
