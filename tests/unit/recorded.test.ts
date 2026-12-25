import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { NotRecorded, recordedService } from '../support/recorded'

const URL_ASKED = 'https://api.sarvam.ai/doc-ai/v1/job/parse'
const HASH_OF_A = 'ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb'
let folder: string

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'recorded-'))
  const recorded = [
    { request: `POST ${URL_ASKED} [["language","ta-IN"],["file","image/png","${HASH_OF_A}"]]`, status: 201, answer: 1 },
    { request: `POST ${URL_ASKED} [["file","audio/webm"]]`, status: 202, answer: 2 },
    { request: `DELETE ${URL_ASKED}`, status: 204, answer: null },
  ]
  await writeFile(join(folder, 'forms.json'), JSON.stringify(recorded))
})
afterAll(() => rm(folder, { recursive: true }))

const ask = (init: RequestInit) =>
  recordedService('forms', { folder: pathToFileURL(`${folder}/`), recording: false }).send(URL_ASKED, init)

function form(...parts: [string, string | Blob][]) {
  const body = new FormData()
  for (const [name, value] of parts) {
    if (typeof value === 'string') body.append(name, value)
    else body.append(name, value, 'any-name')
  }
  return { method: 'POST', body }
}

it('knows a form with a picture again, and notices a changed one', async () => {
  const withPicture = (content: string) =>
    ask(form(['language', 'ta-IN'], ['file', new Blob([content], { type: 'image/png' })]))
  expect(await (await withPicture('a')).json()).toBe(1)
  await expect(withPicture('b')).rejects.toBeInstanceOf(NotRecorded)
})

it('knows a form with a recording again, because a made voice is never quite the same twice', async () => {
  const response = await ask(form(['file', new Blob([crypto.randomUUID()], { type: 'audio/webm' })]))
  expect(await response.json()).toBe(2)
})

it('plays back an answer without a body', async () => {
  const response = await ask({ method: 'DELETE' })
  expect([response.status, await response.text()]).toEqual([204, ''])
})
