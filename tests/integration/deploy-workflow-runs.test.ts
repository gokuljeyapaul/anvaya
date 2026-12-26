import { chmod, readFile, rm, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { standInCloudflare } from '../support/cloudflare-api'
import type { Hyperdrive, Known } from '../support/cloudflare-api'
import { LIVE_SECRETS } from '../support/live'
import { copyRepository } from '../support/terminal'
import { temporaryFolders } from '../support/temporary'
import { jobsOf, readWorkflow, runJob } from '../support/workflow'

const SLOW = 90_000
const HEALTH = 'https://anvaya.dabll.ing/api/health'
const { PATH = '', HOME = '' } = process.env

/** What a person saved in GitHub, in the environment called production. Made up. */
const TO_THE_WORKER = { ...LIVE_SECRETS, SUPABASE_SECRET_KEY: `sb_secret_$HOME"'\`id\`\\n-made-up` }
const FOR_THE_DATABASE = {
  DATABASE_URL: 'postgresql://postgres.madeupproject:coconut-husk@pooler.example.com:6543/postgres',
  DATABASE_CA: '-----BEGIN CERTIFICATE-----\nbWFkZSB1cA==\n-----END CERTIFICATE-----',
}
const FOR_CLOUDFLARE = {
  CLOUDFLARE_API_TOKEN: 'made-up-cloudflare-token',
  CLOUDFLARE_ACCOUNT_ID: 'made-up-cloudflare-account',
}
const SAVED: Record<string, string> = { ...TO_THE_WORKER, ...FOR_THE_DATABASE, ...FOR_CLOUDFLARE }
const FOR_EMAIL = { RESEND_API_KEY: 're_made_up_key', EMAIL_FROM: 'Anvaya <hello@anvaya.test>' }

/** One command that was run. */
interface Ran {
  what: string
  env: Record<string, string>
  /** Everything it could read: what was sent to it, and every file it was pointed at. */
  given: string[]
}
/** Stands in for npm, npx, curl and sleep. Nothing really runs, and nothing leaves this machine. */
const STAND_IN = `#!${process.execPath}
const { appendFileSync, existsSync, readFileSync } = require('node:fs')
const { basename, join, resolve } = require('node:path')
const args = process.argv.slice(2)
const what = [basename(process.argv[1]), ...args].join(' ')
const files = ['wrangler.jsonc', 'api/wrangler.jsonc', ...args.flatMap((one) => one.split('='))]
const given = files.map((one) => resolve(one)).filter((one) => /\\.\\w+$/.test(one) && existsSync(one))
const read = (one) => { try { return readFileSync(one, 'utf8') } catch { return '' } }
appendFileSync(join(__dirname, 'ran'), JSON.stringify({ what, env: process.env, given: [read(0), ...given.map(read)] }) + '\\n')
const { fails } = JSON.parse(read(join(__dirname, 'plan')))
if (fails && what.includes(fails)) process.exit(22)
if (what.startsWith('curl')) console.log('{"ok":true}')
`
const CONNECTED: Hyperdrive = {
  id: 'made-up-hyperdrive-id',
  name: 'anvaya',
  origin: {
    host: 'pooler.example.com',
    port: 6543,
    database: 'postgres',
    scheme: 'postgresql',
    user: 'anvaya_app.madeup',
  },
  caching: { disabled: true },
  mtls: { ca_certificate_id: 'made-up-certificate', sslmode: 'verify-full' },
}

describe('releasing', () => {
  const newFolder = temporaryFolders()
  let [house, tools] = ['', '']
  let cloudflare: ReturnType<typeof standInCloudflare>

  beforeAll(async () => {
    ;[house, tools] = [await newFolder(), await newFolder()]
    cloudflare = standInCloudflare(await newFolder())
    await copyRepository(house, '')
    for (const name of ['npm', 'npx', 'curl', 'sleep']) {
      await writeFile(join(tools, name), STAND_IN)
      await chmod(join(tools, name), 0o755)
    }
  }, SLOW)
  beforeEach(() => rm(join(tools, 'ran'), { force: true }))

  async function release({
    saved = SAVED,
    variables = {},
    known = {},
    ...plan
  }: {
    saved?: Record<string, string>
    variables?: Record<string, string>
    fails?: string
    known?: Partial<Known>
  } = {}) {
    await rm(join(tools, 'ran'), { force: true })
    await writeFile(join(tools, 'plan'), JSON.stringify(plan))
    await cloudflare.begin({ token: FOR_CLOUDFLARE.CLOUDFLARE_API_TOKEN, hyperdrives: [CONNECTED], ...known })
    const workflow = await readWorkflow('deploy.yml')
    const [job = {}] = jobsOf(workflow)
    const { code, output } = runJob(
      workflow,
      job,
      {
        event: 'workflow_dispatch',
        secret: (name) => saved[name] ?? '',
        variable: (name) => variables[name] ?? '',
      },
      house,
      { PATH: `${tools}${delimiter}${PATH}`, HOME, ...cloudflare.env },
    )
    const lines = (await readFile(join(tools, 'ran'), 'utf8').catch(() => '')).split('\n')
    const ran = lines.filter((line) => line !== '').map((line) => JSON.parse(line) as Ran)
    for (const [name, value] of Object.entries({ ...SAVED, ...FOR_EMAIL })) {
      // Anybody can read what this prints. GitHub hides only what it recognises.
      expect(output.includes(value), `${name} was printed`).toBe(false)
      if (name === 'EMAIL_FROM') continue
      expect(ran.filter(({ what }) => what.includes(value)).length, `${name} in a command`).toBe(0)
    }
    expect(output).not.toContain(CONNECTED.origin.user)
    expect(output).not.toContain(CONNECTED.id)
    const looked = (await cloudflare.asked()).length
    const at = (part: string) => ran.findIndex(({ what }) => what.includes(part))
    return { code, output, ran, looked, at, one: (part: string) => ran[at(part)] }
  }
  const MIGRATE = 'npm run migrate'
  const DEPLOY = 'wrangler deploy'
  const MARK = 'npm run place -- live mark'

  it(
    'tests, changes the tables, looks at Hyperdrive, deploys, and then asks the live address, in that order',
    async () => {
      const { code, output, looked, at, one } = await release()
      expect(code, output).toBe(0)
      expect(looked).toBeGreaterThan(0)
      const order = ['npm run verify', MARK, MIGRATE, 'npm run build', DEPLOY, HEALTH].map(at)
      expect(Math.min(...order), order.join()).toBeGreaterThanOrEqual(0)
      const [verify = 0, mark = 0, migrate = 0, build = 0, deploy = 0, health = 0] = order
      expect([verify < mark, mark < migrate, migrate < deploy, build < deploy, deploy < health]).not.toContain(false)
      // An answer that says something went wrong must count as wrong.
      expect(one(HEALTH)?.what).toMatch(/ (?:--fail|-\w*f)/)
    },
    SLOW,
  )

  it(
    'gives each step only what it needs, and the Worker every one of its secrets exactly as it was saved',
    async () => {
      const { ran, one } = await release()
      const has = (part: string) => Object.keys(SAVED).filter((name) => (one(part)?.env[name] ?? '') !== '')
      expect(has('npm run verify')).toEqual([])
      expect(has('npm run build')).toEqual([])
      expect(has(MIGRATE).toSorted()).toEqual(['DATABASE_CA', 'DATABASE_URL'])
      expect(has(MARK).toSorted()).toEqual(['DATABASE_CA', 'DATABASE_URL'])
      expect(has(HEALTH)).toEqual([])
      expect(has(DEPLOY)).toEqual(expect.arrayContaining(['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN']))

      const handedOver = ran.filter(({ what }) => what.includes('wrangler')).flatMap(({ given }) => given)
      const bundles = handedOver.flatMap((text) => {
        try {
          const read = JSON.parse(text) as Record<string, string>
          return 'LINK_SECRET' in read ? [read] : []
        } catch {
          return []
        }
      })
      // The way to the database is Hyperdrive's alone.
      expect(bundles[0]).toEqual({ ...TO_THE_WORKER, ADMINS: 'none' })
      expect(handedOver.join('\n') + (one(DEPLOY)?.what ?? '')).toContain(CONNECTED.id)
    },
    SLOW,
  )

  it(
    'refuses when something was not saved, says only what, and touches nothing',
    async () => {
      for (const missing of Object.keys(SAVED)) {
        const { code, output, looked, at } = await release({ saved: { ...SAVED, [missing]: '' } })
        expect(code, missing).not.toBe(0)
        expect(output).toContain(missing)
        for (const other of Object.keys(SAVED)) {
          if (!missing.includes(other)) expect(output, `without ${missing}`).not.toContain(other)
        }
        expect([at(MIGRATE), at('wrangler'), looked], missing).toEqual([-1, -1, 0])
      }
    },
    SLOW,
  )

  it.each([
    ['npm run verify', [MIGRATE, DEPLOY, HEALTH]],
    // The database for testing was saved here by mistake.
    [MARK, [MIGRATE, DEPLOY, HEALTH]],
    [MIGRATE, [DEPLOY, HEALTH]],
    [DEPLOY, [HEALTH]],
    [HEALTH, []],
  ])(
    'stops, and says so, when this fails: %s',
    async (fails, never) => {
      const { code, at } = await release({ fails })
      expect(code).not.toBe(0)
      expect(at(fails)).toBeGreaterThanOrEqual(0)
      for (const later of never) expect(at(later), later).toBe(-1)
    },
    SLOW,
  )

  it.each([
    ['Cloudflare will not show', { silent: true }],
    ['is not there', { hyperdrives: [] }],
    ['remembers answers', { hyperdrives: [{ ...CONNECTED, ...{ caching: { disabled: false } } }] }],
    ['was left as it comes', { hyperdrives: [{ ...CONNECTED, ...{ caching: {} } }] }],
    ['does not check whom it talks to', { hyperdrives: [{ ...CONNECTED, ...{ mtls: { sslmode: 'require' } } }] }],
    [
      "has the owner's login",
      { hyperdrives: [{ ...CONNECTED, origin: { ...CONNECTED.origin, user: 'postgres.madeup' } }] },
    ],
    ['was never told', { hyperdrives: [{ ...CONNECTED, ...{ mtls: undefined } }] }],
  ] satisfies [string, Partial<Known>][])(
    'never goes live on a Hyperdrive that %s',
    async (_what, known) => {
      const { code, output, at } = await release({ known })
      expect(code).not.toBe(0)
      expect(output).toContain('Hyperdrive')
      expect(at(DEPLOY)).toBe(-1)
    },
    SLOW,
  )

  it(
    'sends email only when that was chosen, and only then needs the keys for it',
    async () => {
      const EMAIL = { EMAIL: 'resend' }
      for (const missing of Object.keys(FOR_EMAIL)) {
        const refused = await release({ saved: { ...SAVED, ...FOR_EMAIL, [missing]: '' }, variables: EMAIL })
        expect(refused.code).not.toBe(0)
        expect(refused.output).toContain(missing)
        expect(refused.at(MIGRATE)).toBe(-1)
      }
      const { code, output, one } = await release({ saved: { ...SAVED, ...FOR_EMAIL }, variables: EMAIL })
      expect(code, output).toBe(0)
      const deploy = one(DEPLOY)
      const told = [deploy?.what, ...(deploy?.given ?? [])].join('\n')
      expect(told).toMatch(/EMAIL\W{1,5}resend/)
      expect(told).toContain('hello@anvaya.test')
      expect(told).toContain(FOR_EMAIL.RESEND_API_KEY)
    },
    SLOW,
  )
})
