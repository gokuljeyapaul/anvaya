import { afterEach, describe, expect, it, vi } from 'vitest'
import { startsChrome } from './support/chrome'
import { freePort, startDesign } from './support/design'
import { holdsPhone } from './support/steps'

const startChrome = startsChrome()

afterEach(() => {
  vi.unstubAllEnvs()
})

/** The page for signing up, which needs no API. */
async function opens() {
  const port = await freePort()
  await startDesign('web-grey', port, 'http://127.0.0.1:9')
  const tab = await startChrome()
  const person = await holdsPhone(tab)
  await person.open(`http://localhost:${String(port)}/sign-up`)
  await person.sees('sign-up.name')
  const chooses = async (tag: string) => {
    await person.sees('language.choose')
    await tab.run(`document.querySelector('[data-step="language.choose"][lang="${tag}"]').click()`)
  }
  return { person, chooses, title: () => tab.run('document.querySelector("h1").innerText') }
}

describe('a language that AI translated and nobody has checked', () => {
  it('is not offered to people', async () => {
    vi.stubEnv('UNCHECKED_LANGUAGES', '')
    const { person } = await opens()
    expect(await person.isThere('language.open')).toBe(false)
  }, 90_000)

  it('can be tried when it is asked for', async () => {
    vi.stubEnv('UNCHECKED_LANGUAGES', 'yes')
    const { person, title, chooses } = await opens()
    const english = await title()
    await person.taps('language.open')
    await chooses('ta-IN')
    await expect.poll(title, { timeout: 10_000 }).not.toBe(english)
    expect(await title()).toMatch(/\p{Script=Tamil}/u)
  }, 90_000)
})
