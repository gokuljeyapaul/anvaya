import { expect, it } from 'vitest'
import { firstOn, newPhone, SITE_ID } from '../support/software-passkey'
import type { PasskeyAnswer } from '../support/software-passkey'

const CREATE = {
  challenge: 'Zmlyc3Q',
  rp: { id: SITE_ID, name: 'Anvaya' },
  user: { id: 'c29tZWJvZHk', name: 'Raman', displayName: 'Raman' },
  pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
}
const bytes = (answer: PasskeyAnswer, part: string) => Buffer.from(String(answer.response[part]), 'base64url')

/** The two numbers of a signature, as Web Crypto wants them: 32 bytes each. */
function plainSignature(der: Buffer): Uint8Array<ArrayBuffer> {
  const middle = 4 + (der[3] ?? 0)
  const halves = [der.subarray(4, middle), der.subarray(middle + 2)]
  return Uint8Array.from(halves.flatMap((half) => [...Buffer.concat([Buffer.alloc(32), half]).subarray(-32)]))
}

/** Checked without any of our code or a library, so the helper can't agree with itself. */
async function isSigned(phone: ReturnType<typeof newPhone>, answer: PasskeyAnswer): Promise<boolean> {
  const { kty = '', crv = '', x = '', y = '' } = await crypto.subtle.exportKey('jwk', firstOn(phone).key)
  const ecdsa = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' }
  const key = await crypto.subtle.importKey('jwk', { kty, crv, x, y }, ecdsa, false, ['verify'])
  const said = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(answer, 'clientDataJSON')))
  const signed = Buffer.concat([bytes(answer, 'authenticatorData'), said])
  return crypto.subtle.verify(ecdsa, key, plainSignature(bytes(answer, 'signature')), signed)
}

it('really signs, whatever the numbers in the signature look like', async () => {
  const phone = newPhone()
  await phone.create(CREATE)
  for (let n = 0; n < 40; n += 1) {
    expect(await isSigned(phone, await phone.get({ challenge: `round${String(n)}` }))).toBe(true)
  }
})

it.each(['signature', 'authenticatorData', 'clientDataJSON'] as const)(
  'a changed %s can still be read, but is no longer signed',
  async (change) => {
    const phone = newPhone()
    await phone.create(CREATE)
    const answer = await phone.get({ challenge: 'c2Vjb25k' }, { change })
    expect(JSON.parse(bytes(answer, 'clientDataJSON').toString())).toMatchObject({ challenge: 'c2Vjb25k' })
    expect(await isSigned(phone, answer)).toBe(false)
  },
)
