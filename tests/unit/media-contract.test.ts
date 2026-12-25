import { contract, ERROR_STATUS } from '@anvaya/shared'
import { expect, it } from 'vitest'

const all = new Map<string, unknown>(Object.entries(contract))

it.each([
  ['startMedia', 'POST', '/media', { who: 'signed_in' }],
  ['finishMedia', 'POST', '/media/:mediaId/completion', { who: 'member' }],
  ['seeMedia', 'GET', '/media/:mediaId', { who: 'member', action: 'see_media' }],
  ['deleteMedia', 'DELETE', '/media/:mediaId', { who: 'member' }],
])('offers %s at %s %s', (name, method, path, access) => {
  expect(all.get(name)).toMatchObject({ method, path, access })
})

it('says why a file was not taken', () => {
  expect(ERROR_STATUS).toMatchObject({ file_too_big: 413, file_type_refused: 415 })
})
