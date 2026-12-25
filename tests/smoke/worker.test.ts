import { spawnSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { convertV4MiniflareOptions, Miniflare, Response as LocalResponse } from 'miniflare'
import type { Request as LocalRequest } from 'miniflare'
import { afterAll, expect, it, vi } from 'vitest'
import { unstable_getMiniflareWorkerOptions as readWorker } from 'wrangler'
import { openBrowser } from '../support/browser'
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

const newFolder = temporaryFolders()
const startPooler = startsPoolers()
const closing: (() => Promise<void>)[] = []
afterAll(async () => {
  vi.unstubAllEnvs()
  await Promise.all(closing.map((close) => close()))
})

/** What would be uploaded, run by the same program that runs it at Cloudflare. */
async function runsAtCloudflare() {
  const house = await newFolder()
  const secrets = Object.entries(LIVE_SECRETS).map(([name, value]) => `${name}=${value}`)
  await copyRepository(house, secrets.join('\n'))
  await mkdir(join(house, 'web/dist/assets'), { recursive: true })
  await writeFile(join(house, 'web/dist/index.html'), PAGE)
  await writeFile(join(house, 'web/dist/assets/index-B7x2.js'), 'made = 1')
  const { status, stdout, stderr } = spawnSync(
    'npx',
    ['wrangler', 'deploy', '--dry-run', '--config', 'api/wrangler.jsonc', '--outdir', 'built'],
    { cwd: house, encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }, timeout: 60_000 },
  )
  expect(status, stdout + stderr).toBe(0)

  const pooler = await startPooler(await createTestDatabase(), 'plain')
  const supabase = createStandInSupabase()
  const strays: string[] = []
  const [r2, sarvam, resend] = [createStandInR2(), createStandInSarvam(), createStandInResend()]
  const outside = outsideWith({ supabase, r2, sarvam, resend }, strays)
  vi.stubEnv('CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE', pooler.url())
  const { workerOptions } = readWorker(join(house, 'api/wrangler.jsonc'))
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
    return new Response(await answer.arrayBuffer(), {
      status: answer.status,
      // As a list, because an object keeps only one of two cookies.
      headers: [...answer.headers],
    })
  }
  return { cloudflare, origin: origin ?? '', visit, pooler, supabase, strays }
}

it('what we upload really runs there: the website, a new circle, and the work of every minute', async () => {
  const { cloudflare, origin, visit, pooler, supabase, strays } = await runsAtCloudflare()
  const page = await visit(new Request(`${origin}/answer`))
  expect([page.status, await page.text()]).toEqual([200, PAGE])
  expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
  expect(await (await visit(new Request(`${origin}/assets/index-B7x2.js`))).text()).toBe('made = 1')
  expect((await visit(new Request(`${origin}/api/health`))).status).toBe(200)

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

  // The check of a passkey is a package of its own, so it has to be seen working there.
  const { phone } = await passkeyPerson({ browser }, 'Kamala', { origin })
  must(await signInWith(browser(), phone, { origin }))

  await pooler.db.exec(`insert into event (kind, thing_id) values ('account_closed', gen_random_uuid())`)
  const worker = await cloudflare.getWorker()
  expect(await worker.scheduled({ cron: '* * * * *' })).toMatchObject({ outcome: 'ok' })
  await expect.poll(() => supabase.asked).toContain('DELETE /admin/users/:id')
  expect(strays).toEqual([])
}, 90_000)
