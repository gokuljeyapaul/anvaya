import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { unstable_startWorker as startWorker } from 'wrangler'
import { temporaryFolders } from '../support/temporary'

const TEASER = fileURLToPath(new URL('../../teaser/', import.meta.url))
const PAGE = '<!doctype html><title>Anvaya</title>'
const newFolder = temporaryFolders()

type Running = Awaited<ReturnType<typeof startWorker>>
let running: Running
const get = (path: string) => running.fetch(`http://teaser.test${path}`, { redirect: 'manual' })

/** Run by the same program that runs it at Cloudflare, with a page of our own and more beside it than there should be. */
beforeAll(async () => {
  const folder = join(await newFolder(), 'teaser')
  await mkdir(folder)
  for (const name of ['wrangler.jsonc', '_headers', '.assetsignore']) await cp(TEASER + name, join(folder, name))
  await writeFile(join(folder, 'index.html'), PAGE)
  await writeFile(join(folder, 'notes.txt'), 'not for visitors')
  running = await startWorker({
    config: join(folder, 'wrangler.jsonc'),
    dev: { server: { port: 0 }, inspector: false, watch: false, logLevel: 'none' },
  })
}, 60_000)
afterAll(() => running.dispose())

it('shows the page, which is asked for again each time and may reach only GitHub’s files', async () => {
  const page = await get('/')
  expect([page.status, await page.text()]).toEqual([200, PAGE])
  const says = (name: string) => page.headers.get(name) ?? ''
  // Else some would still see it when Anvaya itself is there.
  expect(says('cache-control')).toBe('no-cache')
  expect(says('strict-transport-security')).toMatch(/^max-age=\d{8}/)
  expect([says('referrer-policy'), says('x-content-type-options')]).toEqual(['no-referrer', 'nosniff'])
  expect(says('x-frame-options')).toBe('DENY')

  const rules = says('content-security-policy')
    .split(/;\s*/)
    .map((rule) => rule.split(' '))
  const allowed = Object.fromEntries(rules.map(([kind = '', ...where]) => [kind, where.join(' ')]))
  expect(allowed).toMatchObject({
    'default-src': "'none'",
    'connect-src': 'https://raw.githubusercontent.com',
    'frame-ancestors': "'none'",
    'base-uri': "'none'",
    'form-action': "'none'",
  })
  const everywhere = Object.entries(allowed).flatMap(([kind, where]) => (kind === 'connect-src' ? [] : [where]))
  expect(everywhere.join(' ')).not.toMatch(/\*|https?:|unsafe-eval/)
})

it('shows nothing else that is kept beside it', async () => {
  for (const path of ['/wrangler.jsonc', '/.assetsignore', '/_headers', '/notes.txt']) {
    expect([path, (await get(path)).status]).toEqual([path, 404])
  }
})

it('is never taken for the app, whose release asks this before it is done', async () => {
  expect((await get('/api/health')).status).toBe(404)
  expect((await get('/join')).status).toBe(404)
})

it('is called just Anvaya, because a tab cuts off anything longer', async () => {
  const page = await readFile(`${TEASER}index.html`, 'utf8')
  expect(/<title>(.*)<\/title>/.exec(page)?.[1]).toBe('Anvaya')
  expect(page).toContain('<meta property="og:title" content="Anvaya" />')
})
