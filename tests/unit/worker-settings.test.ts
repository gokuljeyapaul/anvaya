import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { readChoices } from '../../api/src/choices'
import { LIVE_SECRETS } from '../support/live'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const OURS = 'https://anvaya.dabll.ing'

interface WorkerSettings {
  main?: string
  vars?: Record<string, string>
  secrets?: { required?: string[] }
  triggers?: { crons?: string[] }
  durable_objects?: { bindings?: { name: string; class_name: string }[] }
  migrations?: { tag: string; new_classes?: string[]; new_sqlite_classes?: string[] }[]
  assets?: { directory?: string; binding?: string; not_found_handling?: string; run_worker_first?: unknown }
  routes?: { pattern: string; custom_domain?: boolean; zone_name?: string }[]
  hyperdrive?: { binding: string }[]
  compatibility_flags?: string[]
  workers_dev?: boolean
  preview_urls?: boolean
  observability?: { enabled?: boolean; logs?: { invocation_logs?: boolean } }
}

const read = ts.parseConfigFileTextToJson('wrangler.jsonc', readFileSync(`${ROOT}api/wrangler.jsonc`, 'utf8'))
const settings = read.config as WorkerSettings

it('catches up every minute, with its database behind Hyperdrive', () => {
  expect(settings.triggers?.crons).toEqual(['* * * * *'])
  expect(settings.hyperdrive).toMatchObject([{ binding: 'HYPERDRIVE' }])
  expect(settings.compatibility_flags).toContain('nodejs_compat')
})

it('hands out the website, with our own code first so that every page gets its headers', () => {
  const { directory = '', ...assets } = settings.assets ?? {}
  // Whichever design was built there: scripts/build-online.js.
  expect(resolve(ROOT, 'api', directory)).toBe(resolve(ROOT, 'dist/website'))
  expect(assets).toEqual({ binding: 'ASSETS', not_found_handling: 'single-page-application', run_worker_first: true })
})

it('has one address of its own, and the short one only leads there', () => {
  expect(settings.vars?.WEB_ORIGIN).toBe(OURS)
  const routes = (settings.routes ?? []).toSorted((a, b) => a.pattern.localeCompare(b.pattern))
  expect(routes).toEqual([
    { pattern: 'anvaya.dabll.ing', custom_domain: true },
    { pattern: 'dabll.ing/anvaya', zone_name: 'dabll.ing' },
    { pattern: 'dabll.ing/anvaya/*', zone_name: 'dabll.ing' },
  ])
  // Cloudflare would otherwise add public addresses nobody asked for.
  expect(settings.workers_dev).toBe(false)
  expect(settings.preview_urls).toBe(false)
})

/** Wrangler takes a custom domain from another Worker without asking, and stops when a route is another's. */
it('the teaser is a Worker of its own without code, and claims no address by itself', () => {
  const text = readFileSync(`${ROOT}teaser/wrangler.jsonc`, 'utf8')
  const teaser = ts.parseConfigFileTextToJson('wrangler.jsonc', text).config as WorkerSettings & { name?: string }
  expect(teaser.name).toBe('anvaya-teaser')
  expect(teaser).toMatchObject({ workers_dev: false, preview_urls: false })
  for (const never of ['main', 'routes', 'route', 'vars', 'triggers']) expect(teaser).not.toHaveProperty(never)
})

it('writes that address nowhere in the code, so moving is one change', () => {
  const files = execFileSync('git', ['ls-files', 'api', 'shared', 'web', 'db', 'scripts', '.github', 'teaser'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  const holding = files.split('\n').filter((file) => file !== '' && readFileSync(ROOT + file).includes('dabll.ing'))
  // Storage must be told as well. That the two agree is tested with sending files.
  expect(holding.toSorted()).toEqual(['api/r2-cors.json', 'api/wrangler.jsonc'])
  const naming = Object.entries(settings.vars ?? {}).filter(([, value]) => value.includes('dabll.ing'))
  expect(naming.map(([name]) => name)).toEqual(['WEB_ORIGIN'])
})

it('chooses only real services, with no email and no pages sent to Sarvam to begin with', () => {
  const { vars = {} } = settings
  expect(vars).toMatchObject({ APP_ENV: 'live', EMAIL: 'off', AI_PAGES: 'off', AI: 'sarvam' })
  expect(() => readChoices(vars)).not.toThrow()
})

it('leaves it to online.json which design is online, and whether the teaser is in front', () => {
  expect(settings.vars).not.toHaveProperty('FRONT_PAGE')
  const { design, front, ...more } = JSON.parse(readFileSync(`${ROOT}online.json`, 'utf8')) as Record<string, unknown>
  expect(['app', 'lamp']).toContain(design)
  expect(['teaser', 'design']).toContain(front)
  expect(more).toEqual({})
})

it('allows little for the time of trying, and the guide names what to go back to', () => {
  expect(settings.vars).toMatchObject({
    DAILY_LIMIT_INR: '10',
    DAILY_SHARE_INR: '5',
    SAFETY_DAILY_LIMIT_INR: '5',
    SAFETY_PERSON_DAILY_INR: '2',
    NEW_ACCOUNTS_DAILY_MAX: '20',
    NEW_ACCOUNTS_NETWORK_MAX: '10',
  })
  const guide = readFileSync(`${ROOT}docs/GOING_LIVE.md`, 'utf8')
  const line = guide.split('\n').find((one) => one.includes('`DAILY_LIMIT_INR` 75')) ?? ''
  for (const back of ['SAFETY_DAILY_LIMIT_INR` 25', 'SAFETY_PERSON_DAILY_INR` 5', 'DAILY_SHARE_INR` 20'])
    expect(line).toContain(back)
  expect(line).toContain('NEW_ACCOUNTS_DAILY_MAX` 200')
})

it('names every secret, so none can be forgotten, and writes none of them down', () => {
  const names = Object.keys(LIVE_SECRETS).toSorted()
  expect(settings.secrets?.required?.toSorted()).toEqual(names)
  const never = /SECRET|KEY|TOKEN|PASSWORD|DATABASE_URL|DATABASE_CA|SUPABASE_URL|R2_ENDPOINT/
  expect(Object.keys(settings.vars ?? {}).filter((name) => never.test(name))).toEqual([])
})

it('Cloudflare keeps our own reports, but not every request: those would hold private links', () => {
  expect(settings.observability?.enabled).toBe(true)
  expect(settings.observability?.logs?.invocation_logs).toBe(false)
})

/** The free plan knows only objects that keep things with SQLite, and an object without its class stops the release. */
it('has one object for the live lines of each person, of the kind that the free plan allows', () => {
  const { durable_objects: objects, migrations = [], vars } = settings
  expect(objects?.bindings).toEqual([{ name: 'LIVE_LINES', class_name: 'LiveLines' }])
  expect(migrations.flatMap((one) => one.new_sqlite_classes ?? [])).toEqual(['LiveLines'])
  expect(migrations.flatMap((one) => one.new_classes ?? [])).toEqual([])
  expect(vars?.LIVE).toBe('cloudflare')
})
