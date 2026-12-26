import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LINE_CLOSED, LIVE } from '@anvaya/shared'
import { expect, it } from 'vitest'
import { runsAtCloudflare } from '../support/at-cloudflare'
import { openBrowser } from '../support/browser'
import { ARJUN, arjunStartsACircle, must } from '../support/people'
import { passkeyPerson, signInWith } from '../support/passkeys'
import { PAGE } from '../support/worker'
import { atHome } from '../support/home'

const TEASER = fileURLToPath(new URL('../../teaser', import.meta.url))
const upload = runsAtCloudflare()
/** A page and its code, in place of a design. */
const website = async (folder: string) => {
  await mkdir(join(folder, 'assets'))
  await writeFile(join(folder, 'index.html'), PAGE)
  await writeFile(join(folder, 'assets/index-B7x2.js'), 'made = 1')
}

/** With the rules it has when it stands alone, while every other address keeps the app's. */
async function isTheTeaser(front: Response) {
  const isTeaser = (await front.text()) === (await readFile(join(TEASER, 'index.html'), 'utf8'))
  expect([front.status, isTeaser]).toEqual([200, true])
  const alone = await readFile(join(TEASER, '_headers'), 'utf8')
  const rules = [...alone.matchAll(/^ {2}([\w-]+): (.*)$/gm)]
  expect(rules.length).toBeGreaterThan(5)
  for (const [, name = '', value] of rules) expect(front.headers.get(name), name).toBe(value)
}

async function showsTheTeaserInFront(origin: string, visit: (request: Request) => Promise<Response>) {
  const at = (path: string) => visit(new Request(origin + path))
  await isTheTeaser(await at('/'))
  const app = (await at('/answer')).headers.get('content-security-policy')
  expect(app).not.toMatch(/unsafe|github/)
  for (const path of ['/join', '/teaser', '/teaser.html', '/teaser/', '/_headers', '/nothing-here']) {
    const page = await at(path)
    expect([path, page.status, await page.text()]).toEqual([path, 200, PAGE])
    expect(page.headers.get('content-security-policy'), path).toBe(app)
  }
}

/** Over a real WebSocket, held by the real kind of object. */
async function hasALiveLine({ cloudflare, origin, visit }: Awaited<ReturnType<typeof upload>>) {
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
  const there = await upload({ choice: { design: 'app', front: 'teaser' }, website })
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

it('with a design in front, the teaser is only at /teaser, and an address of one of its films leads there', async () => {
  const { origin, visit, strays } = await upload({ choice: { design: 'app', front: 'design' }, website })
  const at = (path: string) => visit(new Request(origin + path))
  await isTheTeaser(await at('/teaser'))
  const front = await at('/')
  const page = await front.text()
  expect(page).toContain('<title>Anvaya</title>')
  expect(front.headers.get('content-security-policy')).toBe(
    (await at('/answer')).headers.get('content-security-policy'),
  )
  const [, script = ''] = /<script src="(\/[\w-]+\.js)"><\/script>/.exec(page) ?? []
  const code = await at(script)
  expect(code.headers.get('content-type')).toContain('javascript')
  expect(await code.text()).toContain('/teaser')
  expect(strays).toEqual([])
}, 90_000)
