import { spawnSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LINE_CLOSED, LIVE } from '@anvaya/shared'
import { convertV4MiniflareOptions, Miniflare, Response as LocalResponse } from 'miniflare'
import type { Request as LocalRequest } from 'miniflare'
import { afterAll, expect, it, vi } from 'vitest'
import { unstable_getMiniflareWorkerOptions as readWorker } from 'wrangler'
import { openBrowser } from '../support/browser'
import { CLOUDFLARE, standInCloudflare } from '../support/cloudflare-api'
import { createTestDatabase } from '../support/database'
import { LIVE_SECRETS } from '../support/live'
import { ARJUN, arjunStartsACircle, must } from '../support/people'
import { passkeyPerson, signInWith } from '../support/passkeys'
import { startsPoolers } from '../support/pooler'
import { createStandInR2 } from '../support/r2'
import { createStandInResend } from '../support/resend'
import { createStandInSarvam } from '../support/sarvam'
import { createStandInSupabase } from '../support/supabase'
import { copyRepository } from '../support/terminal'
import { temporaryFolders } from '../support/temporary'
import { outsideWith, PAGE } from '../support/worker'
import { atHome } from '../support/home'

const TEASER = fileURLToPath(new URL('../../teaser', import.meta.url))
const newFolder = temporaryFolders()
const startPooler = startsPoolers()
const closing: (() => Promise<void>)[] = []
afterAll(async () => {
  vi.unstubAllEnvs()
  await Promise.all(closing.map((close) => close()))
})

const HYPERDRIVE = {
  ...{ id: 'made-up-hyperdrive-id', name: 'anvaya' },
  origin: {
    host: 'pooler.example.com',
    port: 6543,
    database: 'postgres',
    scheme: 'postgres',
    user: 'anvaya_app.madeup',
  },
}

/** The step of a release that puts together what is uploaded. */
async function prepares(house: string) {
  const cloudflare = standInCloudflare(await newFolder())
  await cloudflare.begin({ hyperdrives: [HYPERDRIVE] })
  const { PATH = '', HOME = '' } = process.env
  const keys = { CLOUDFLARE_API_TOKEN: CLOUDFLARE.token, CLOUDFLARE_ACCOUNT_ID: CLOUDFLARE.account, ...LIVE_SECRETS }
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ['scripts/prepare-release.js', 'api/wrangler.release.json', join(await newFolder(), 'secrets.json')],
    { cwd: house, encoding: 'utf8', env: { PATH, HOME, ...cloudflare.env, ...keys } },
  )
  expect(status, stdout + stderr).toBe(0)
}

/** What would be uploaded, run by the same program that runs it at Cloudflare. */
async function runsAtCloudflare() {
  const house = await newFolder()
  const secrets = Object.entries(LIVE_SECRETS).map(([name, value]) => `${name}=${value}`)
  await copyRepository(house, secrets.join('\n'))
  await mkdir(join(house, 'web/dist/assets'), { recursive: true })
  await writeFile(join(house, 'web/dist/index.html'), PAGE)
  await writeFile(join(house, 'web/dist/assets/index-B7x2.js'), 'made = 1')
  await prepares(house)
  const { status, stdout, stderr } = spawnSync(
    'npx',
    ['wrangler', 'deploy', '--dry-run', '--config', 'api/wrangler.release.json', '--outdir', 'built'],
    { cwd: house, encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }, timeout: 60_000 },
  )
  expect(status, stdout + stderr).toBe(0)

  const pooler = await startPooler(await createTestDatabase(), 'plain')
  const supabase = createStandInSupabase()
  const strays: string[] = []
  const [r2, sarvam, resend] = [createStandInR2(), createStandInSarvam(), createStandInResend()]
  const outside = outsideWith({ supabase, r2, sarvam, resend }, strays)
  vi.stubEnv('CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE', pooler.url())
  const { workerOptions } = readWorker(join(house, 'api/wrangler.release.json'))
  // It is built already.
  delete workerOptions.modulesRules
  const passOn = async (request: LocalRequest) => {
    const { method, url, headers } = request
    const body = method === 'GET' || method === 'HEAD' ? {} : { body: await request.arrayBuffer() }
    const answer = await outside(url, { method, headers: [...headers], ...body })
    const { status, headers: said } = answer
    return new LocalResponse(await answer.arrayBuffer(), { status, headers: [...said] })
  }
  const cloudflare = new Miniflare(
    convertV4MiniflareOptions({
      ...workerOptions,
      name: 'anvaya',
      modules: true,
      script: await readFile(join(house, 'api/built/index.js'), 'utf8'),
      cf: false,
      outboundService: passOn,
    }),
  )
  closing.push(() => cloudflare.dispose())
  const { WEB_ORIGIN: origin } = workerOptions.bindings as Record<string, string>
  const visit = async (request: Request): Promise<Response> => {
    const { method, url, headers } = request
    const body = method === 'GET' || method === 'HEAD' ? {} : { body: await request.arrayBuffer() }
    const answer = await cloudflare.dispatchFetch(url, { method, headers: [...headers], ...body })
    // An answer without a body can't be made with an empty one.
    return new Response(answer.status === 204 ? null : await answer.arrayBuffer(), {
      status: answer.status,
      // As a list, because an object keeps only one of two cookies.
      headers: [...answer.headers],
    })
  }
  return { cloudflare, origin: origin ?? '', visit, pooler, supabase, strays }
}

/** With the rules it has when it stands alone, while every other address keeps the app's. */
async function showsTheTeaserInFront(origin: string, visit: (request: Request) => Promise<Response>) {
  const at = (path: string) => visit(new Request(origin + path))
  const front = await at('/')
  const isTeaser = (await front.text()) === (await readFile(join(TEASER, 'index.html'), 'utf8'))
  expect([front.status, isTeaser]).toEqual([200, true])
  const alone = await readFile(join(TEASER, '_headers'), 'utf8')
  const rules = [...alone.matchAll(/^ {2}([\w-]+): (.*)$/gm)]
  expect(rules.length).toBeGreaterThan(5)
  for (const [, name = '', value] of rules) expect(front.headers.get(name), name).toBe(value)

  const app = (await at('/answer')).headers.get('content-security-policy')
  expect(app).not.toMatch(/unsafe|github/)
  for (const path of ['/join', '/teaser', '/teaser.html', '/teaser/', '/_headers', '/nothing-here']) {
    const page = await at(path)
    expect([path, page.status, await page.text()]).toEqual([path, 200, PAGE])
    expect(page.headers.get('content-security-policy'), path).toBe(app)
  }
}

/** Over a real WebSocket, held by the real kind of object. */
async function hasALiveLine({ cloudflare, origin, visit }: Awaited<ReturnType<typeof runsAtCloudflare>>) {
  const { call: arjun, cookies } = openBrowser({ send: visit, baseUrl: `${origin}/api`, origin })
  must(await arjun('signIn', { email: ARJUN.email, password: ARJUN.password }))
  const [circle] = must(await atHome(arjun)).circles
  const connects = (from: string) =>
    cloudflare.dispatchFetch(`${origin}/api/v1${LIVE.path}`, {
      headers: { upgrade: 'websocket', origin: from, cookie: cookies() },
    })
  expect((await connects('https://example.com')).status).toBe(403)
  const { status, webSocket: line } = await connects(origin)
  expect(status).toBe(101)
  if (!line) throw new Error('There is no line')
  const heard: unknown[] = []
  const closed: number[] = []
  line.addEventListener('message', ({ data }) => heard.push(data))
  line.addEventListener('close', ({ code }) => closed.push(code))
  line.accept()
  line.send(LIVE.ping)
  await expect.poll(() => heard).toEqual([LIVE.pong])
  const post = { text: null, mediaIds: [], happened: null, circleIds: [circle?.id ?? ''] }
  const { id } = must(await arjun('createPost', { ...post, text: 'Our news' }))
  must(await arjun('deletePost', { postId: id }))
  await expect.poll(() => heard, { timeout: 5000 }).toContain(LIVE.ring)
  must(await arjun('signOut', {}))
  await expect.poll(() => closed, { timeout: 5000 }).toEqual([LINE_CLOSED.signedOut])
}

it('what we upload really runs there: the website, a new circle, and the work of every minute', async () => {
  const there = await runsAtCloudflare()
  const { cloudflare, origin, visit, pooler, supabase, strays } = there
  const page = await visit(new Request(`${origin}/answer`))
  expect([page.status, await page.text()]).toEqual([200, PAGE])
  expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
  expect(await (await visit(new Request(`${origin}/assets/index-B7x2.js`))).text()).toBe('made = 1')
  expect((await visit(new Request(`${origin}/api/health`))).status).toBe(200)
  await showsTheTeaserInFront(origin, visit)

  // Two cookies in one header are one broken cookie, and whoever signs up would be signed out again.
  const cousin = JSON.stringify({ ...ARJUN, email: 'cousin@example.com' })
  const asked = { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: cousin }
  const set = (await cloudflare.dispatchFetch(`${origin}/api/v1/accounts`, asked)).headers.getSetCookie()
  expect(set.map((one) => one.split('=')[0])).toEqual(['__Host-session', '__Host-phone'])
  for (const one of set) expect(one.match(/__Host-/g)).toHaveLength(1)

  const browser = () => openBrowser({ send: visit, baseUrl: `${origin}/api`, origin }).call
  const { arjun, circle } = await arjunStartsACircle({ browser })
  expect(must(await atHome(arjun)).circles.map(({ id }) => id)).toEqual([circle.id])
  must(await browser()('signIn', { email: ARJUN.email, password: ARJUN.password }))

  await hasALiveLine(there)

  // The check of a passkey is a package of its own, so it has to be seen working there.
  const { phone } = await passkeyPerson({ browser }, 'Kamala', { origin })
  must(await signInWith(browser(), phone, { origin }))

  await pooler.db.exec(`insert into event (kind, thing_id) values ('account_closed', gen_random_uuid())`)
  const worker = await cloudflare.getWorker()
  expect(await worker.scheduled({ cron: '* * * * *' })).toMatchObject({ outcome: 'ok' })
  await expect.poll(() => supabase.asked).toContain('DELETE /admin/users/:id')
  expect(strays).toEqual([])
}, 90_000)
