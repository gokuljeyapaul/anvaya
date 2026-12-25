import { globSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { harmless, harmlessAnswer } from '../support/harmless'

// The repository is public. These rules are written apart from the recorder's own, so one mistake can't hide in both.
const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const FILES = ['tests/recorded/*.json', 'evals/recorded/**/*.json'].flatMap((glob) => globSync(glob, { cwd: ROOT }))
const ADDRESSES = /https?:\/\/[^\s"\\]+/giu
const HOSTS = /^https?:\/\/(api\.sarvam\.ai|ollama\.com|(api\.anvaya|storage)\.test)(\/|$)/u
/** The fingerprint of a picture in this repository, by which a recorded question is found. */
const PICTURE = /\["file","image\/(jpeg|png)","[0-9a-f]{64}"\]/gu
const SOUND = /^(SUQz|\/\/P|UklGR)/u

/** What is wrong with it. Never the secret itself, because everybody can read the build's log. */
function dangersIn(text: string): string[] {
  const addresses = text.match(ADDRESSES) ?? []
  const long = text.replaceAll(PICTURE, '').match(/[A-Za-z0-9+/=]{32,}/gu) ?? []
  const dangers = {
    'an Amazon signature': /x-amz-/iu.test(text),
    'an address with something after a "?"': addresses.some((one) => /[?#@]/u.test(one)),
    'a token in an address': /[?&;](sig|signature|token|key|\w*[-_](token|key))=/iu.test(text),
    'a private address': !addresses.every((one) => HOSTS.test(one)),
    'a bearer token': /bearer\s+[\w.-]{8}/iu.test(text),
    'a signed token': /\beyJ[\w-]{8}/u.test(text),
    'a key': /\b(sk|pk)[-_]\w{8}|\b(AKIA|ASIA)[A-Z0-9]{8}/u.test(text),
    'a long secret': long.some((run) => !SOUND.test(run) && /\d/u.test(run) && /[a-z]/iu.test(run)),
  }
  return Object.entries(dangers).flatMap(([what, isThere]) => (isThere ? [what] : []))
}
function textsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([name, one]) => [name, ...textsIn(one)])
}

it('finds the recordings', () => {
  expect(FILES.length).toBeGreaterThan(100)
})

it.each(FILES)('%s holds nothing private', (file) => {
  const texts = textsIn(JSON.parse(readFileSync(`${ROOT}${file}`, 'utf8')))
  expect([...new Set(texts.flatMap(dangersIn))]).toEqual([])
})

// All made up. Some are in pieces, or a secret scanner would stop us for them.
const HEX = '0123456789abcdef'.repeat(4)
const SECRETS = [
  `https://uploads.s3.ap-south-1.amazonaws.com/account-7/page?X-Amz-Credential=ASIA1&X-Amz-Signature=${HEX}`,
  'Look at https://files.blob.core.windows.net/a/b.json?sv=1&sig=abc%3D, then answer',
  'https://api.sarvam.ai/file?token=abc',
  'https://me:secret@storage.test/file',
  'Authorization: Bearer abcdefgh.12345678',
  ['eyJ', 'hbGciOiJ9J9J9J9.', 'eyJ', 'zdWIiOi.abc-def_123'].join(''),
  ['sk', 'proj', 'abcdefgh12345678'].join('-'),
  ['ASIA', 'ABCDEFGH12345678'].join(''),
  HEX,
  `${'aB3-'.repeat(12)}x`,
]

describe('the recorder', () => {
  it.each(SECRETS.map((secret, i) => [i, secret] as const))('takes out secret %i, wherever it stands', (_i, secret) => {
    const cleaned = JSON.stringify(harmlessAnswer({ any: [{ name: secret, words: `He said ${secret} twice` }] }))
    expect(cleaned.length).toBeLessThan(JSON.stringify(secret).length * 2 + 60)
    expect(textsIn(JSON.parse(cleaned)).flatMap(dangersIn)).toEqual([])
    for (const part of ['abc%3D', 'account-7', 'me:secret', HEX, 'aB3-aB3-', '12345678'])
      expect(cleaned).not.toContain(part)
  })

  it.each([
    'Dear Meera, the mangoes came on [Tuesday] 14 May. I kept 12 for you.',
    'அன்புள்ள தாத்தா, ஜனவரி 9 அன்று மதுரை வருகிறேன்.',
    '20261224_5ac479c6-23ba-4fe6-949f-6d9b0f01c4cd',
    'https://api.sarvam.ai/doc-ai/schemas/PublicJobBody.json',
    'https://storage.test/transcript',
    `SUQz${'aB3+'.repeat(20)}`,
    `//PAxABI${'aB3+'.repeat(400)}`,
  ])('leaves words, ids and sound alone: %s', (text) => {
    expect(harmless(text)).toBe(text)
  })
})
