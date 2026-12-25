import { beforeEach, describe, expect, it } from 'vitest'
import { consentDatabase, voiceConsent } from '../support/products'

describe('proof that somebody lent their voice', () => {
  let family: Awaited<ReturnType<typeof consentDatabase>>
  beforeEach(async () => {
    family = await consentDatabase()
  })

  it('exists once they said yes', async () => {
    const paati = await family.person()
    await family.says(paati, true)
    expect(await voiceConsent(family.db, paati)).toBeTruthy()
  })

  it('does not exist when they were never asked, or only said yes to something else', async () => {
    const paati = await family.person()
    expect(await voiceConsent(family.db, paati)).toBeNull()
    await family.says(paati, true, 'ai_processing')
    expect(await voiceConsent(family.db, paati)).toBeNull()
  })

  it('ends with a no, and comes back with a new yes', async () => {
    const paati = await family.person()
    await family.says(paati, true)
    await family.says(paati, false)
    expect(await voiceConsent(family.db, paati)).toBeNull()
    await family.says(paati, true)
    expect(await voiceConsent(family.db, paati)).toBeTruthy()
  })

  it('is never borrowed from somebody else', async () => {
    const [paati, appa] = [await family.person(), await family.person()]
    await family.says(paati, true)
    expect(await voiceConsent(family.db, appa)).toBeNull()
    expect(await voiceConsent(family.db, crypto.randomUUID())).toBeNull()
  })

  // They can't have said it themselves. A child isn't even a person here: see child-profiles.test.ts.
  it('never exists for someone who has never signed in', async () => {
    const appa = await family.person({ joined: false })
    await family.says(appa, true)
    expect(await voiceConsent(family.db, appa)).toBeNull()
  })
})
