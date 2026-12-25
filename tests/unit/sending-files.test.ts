import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import type { PutFile } from '../../web/src/recording/outbox'
import { createOutbox } from '../../web/src/recording/outbox'
import { createMemoryDrafts } from '../support/drafts'

const file = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url))
const LINK = 'https://storage.test/upload-here'
const SOUND = new Blob(['some sound'], { type: 'audio/webm;codecs=opus' })

async function sender(send: typeof fetch): Promise<PutFile> {
  const path = file('web/src/recording/put-file.ts')
  const module = existsSync(path) ? ((await import(path)) as Record<string, unknown>) : {}
  expect(module.createPutFile, 'createPutFile in web/src/recording/put-file.ts').toBeTypeOf('function')
  return (module.createPutFile as (send: typeof fetch) => PutFile)(send)
}

/** Sends one file, and gives back what storage was asked and what the phone then thinks. */
async function sends(answer: () => Response | Promise<Response>) {
  const asked: Request[] = []
  const put = await sender((input, init) => {
    asked.push(new Request(input, init))
    return Promise.resolve(answer())
  })
  return { arrived: await put(LINK, SOUND, 'audio/webm'), asked }
}
const answers = (status: number) => () => new Response(null, { status })

it('a phone sends a file with the exact type the link was made for, and never over another file', async () => {
  const { arrived, asked } = await sends(answers(200))
  expect(arrived).toBe(true)
  expect(asked).toHaveLength(1)
  const [{ method, url, headers } = new Request(LINK), sent = asked[0]] = asked
  expect([method, url]).toEqual(['PUT', LINK])
  // The recorder's own type says more, and then storage would refuse the signature.
  expect(headers.get('content-type')).toBe('audio/webm')
  expect(headers.get('if-none-match')).toBe('*')
  expect(await sent?.text()).toBe('some sound')
  // Storage is somebody else's address, so it is told nothing about who we are.
  expect(sent?.credentials).not.toBe('include')
})

it('a file that is already there has arrived: the first answer was only lost on the way', async () => {
  expect((await sends(answers(412))).arrived).toBe(true)
})

it('anything else has not arrived, and never throws', async () => {
  for (const status of [400, 403, 404, 500, 503]) expect((await sends(answers(status))).arrived).toBe(false)
  expect((await sends(() => Promise.reject(new TypeError('offline')))).arrived).toBe(false)
})

it('storage lets exactly that through, from our own address only', async () => {
  expect(existsSync(file('api/r2-cors.json')), 'api/r2-cors.json').toBe(true)
  const rules = JSON.parse(readFileSync(file('api/r2-cors.json'), 'utf8')) as Record<string, unknown>[]
  const read = ts.parseConfigFileTextToJson('wrangler.jsonc', readFileSync(file('api/wrangler.jsonc'), 'utf8'))
  const { vars } = read.config as { vars: Record<string, string> }
  expect(rules).toHaveLength(1)
  const [rule = {}] = rules
  // As the dashboard of R2 takes it.
  expect(rule).toMatchObject({ AllowedOrigins: [vars.WEB_ORIGIN], AllowedMethods: ['PUT'] })
  const allowed = (rule.AllowedHeaders as string[]).map((name) => name.toLowerCase()).toSorted()
  expect(allowed).toEqual(['content-type', 'if-none-match'])
  const { asked } = await sends(answers(200))
  for (const [name] of asked[0]?.headers ?? []) expect(allowed).toContain(name)
})

it('a story stays on the phone and is tried again when we ask it to wait a little', async () => {
  const drafts = createMemoryDrafts()
  const busy = (() => Promise.resolve({ ok: false, error: 'too_many_tries' })) as unknown as Call
  const outbox = createOutbox('story', drafts, busy, () => Promise.resolve(true))
  await outbox.keep({ recording: SOUND, contentType: 'audio/webm', aiAllowed: false })
  expect(await outbox.deliver()).toBe('waiting')
  expect(await drafts.load('story')).not.toBeNull()
})
