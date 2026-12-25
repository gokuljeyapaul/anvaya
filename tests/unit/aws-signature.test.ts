import { describe, expect, it } from 'vitest'
import { sha256, signatureFor, UNSIGNED } from '../support/aws-signature'

/** The examples in "Authenticating Requests: AWS Signature Version 4", with the made-up keys AWS published there. */
const SECRET = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY'
const credential = 'AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request'
const at = '20130524T000000Z'
const HOST = 'https://examplebucket.s3.amazonaws.com'
const NOTHING = sha256('')

describe('our own check of signatures agrees with AWS about', () => {
  it.each([
    [
      'reading part of a file',
      { method: 'GET', path: '/test.txt', payload: NOTHING, more: { range: 'bytes=0-9' } },
      'f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41',
    ],
    [
      'writing a file with a strange name',
      {
        method: 'PUT',
        path: '/test%24file.text',
        payload: sha256('Welcome to Amazon S3.'),
        more: { date: 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-storage-class': 'REDUCED_REDUNDANCY' },
      },
      '98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd',
    ],
    [
      'a setting of the bucket',
      { method: 'GET', path: '/?lifecycle', payload: NOTHING, more: {} },
      'fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543',
    ],
    [
      'listing files',
      { method: 'GET', path: '/?max-keys=2&prefix=J', payload: NOTHING, more: {} },
      '34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7',
    ],
  ])('%s', (_what, { method, path, payload, more }, signature) => {
    const headers = new Headers({ 'x-amz-date': at, 'x-amz-content-sha256': payload })
    for (const [name, value] of Object.entries(more)) headers.set(name, value)
    headers.set('host', new URL(HOST).host)
    const signedHeaders = [...headers.keys()].toSorted().join(';')
    const asked = { method, url: new URL(HOST + path), headers }
    expect(signatureFor(asked, { credential, signedHeaders, at, payload }, SECRET)).toBe(signature)
  })

  it('a link that is signed in its address', () => {
    const url = new URL(`${HOST}/test.txt`)
    const signedHeaders = 'host'
    for (const [name, value] of Object.entries({
      Algorithm: 'AWS4-HMAC-SHA256',
      Credential: credential,
      Date: at,
      Expires: '86400',
      SignedHeaders: signedHeaders,
    })) {
      url.searchParams.set(`X-Amz-${name}`, value)
    }
    const asked = { method: 'GET', url, headers: new Headers({ host: url.host }) }
    expect(signatureFor(asked, { credential, signedHeaders, at, payload: UNSIGNED }, SECRET)).toBe(
      'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    )
  })
})
