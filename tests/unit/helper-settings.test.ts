import { describe, expect, it } from 'vitest'
import { chooseAi } from '../../api/src/choose-ai'
import { readChoices } from '../../api/src/choices'
import { openProviders, refusalOf } from '../support/providers'
import { SECRETS } from '../support/sarvam'

/** All live but for email, so something is always refused, and says what. */
const LIVE = {
  APP_ENV: 'live',
  DATABASE: 'supabase',
  FILES: 'r2',
  SIGN_IN: 'supabase',
  AI: 'sarvam',
  AI_PAGES_KEPT_BY_SARVAM: 'accepted',
  ...SECRETS,
}
const helperIn = (settings: Record<string, string>) =>
  new Map<string, unknown>(Object.entries(chooseAi(settings))).get('helper')
const priceOf = (settings: Record<string, string>, name: string) =>
  new Map<string, number>(Object.entries(chooseAi(settings).prices)).get(name)

function refusedIn(settings: Record<string, string>): string {
  try {
    readChoices(settings)
    return 'nothing was refused'
  } catch (error) {
    return String(error)
  }
}

describe('HELPER', () => {
  const open = openProviders()

  it('rehearses when nothing is chosen, and otherwise follows AI', () => {
    for (const settings of [{}, { ...SECRETS, AI: 'sarvam' }, { ...SECRETS, HELPER: 'sarvam' }]) {
      expect(helperIn(settings), JSON.stringify(Object.keys(settings))).toMatchObject({
        hear: expect.any(Function) as unknown,
        understand: expect.any(Function) as unknown,
      })
    }
  })

  it('off leaves nobody to do it, and everybody else in place', () => {
    expect(helperIn({ ...SECRETS, AI: 'sarvam', HELPER: 'off' })).toBeNull()
    expect(chooseAi({ ...SECRETS, AI: 'sarvam', HELPER: 'off' }).voice).toBeDefined()
    expect(refusedIn({ ...LIVE, HELPER: 'off' })).not.toContain('HELPER')
  })

  it.each(['nobody', 'agents'])('refuses %s, and says what it could be', async (name) => {
    const refusal = await refusalOf(open, { HELPER: name })
    for (const part of [`HELPER=${name}`, 'rehearsal', 'sarvam', 'off']) expect(refusal).toContain(part)
  })

  it('refuses to pretend in the live app', () => {
    expect(refusedIn({ ...LIVE, HELPER: 'rehearsal' })).toContain('HELPER=rehearsal')
  })

  it('costs at least what Sarvam asks for half a minute and one answer', () => {
    const sarvam = { ...SECRETS, AI: 'sarvam' }
    // Saaras costs 49 paise a minute, and takes up to 30 seconds at once.
    expect(priceOf(sarvam, 'hearClip') ?? 0).toBeGreaterThanOrEqual(25)
    expect(priceOf(sarvam, 'understand') ?? 0).toBeGreaterThanOrEqual(1)
  })
})
