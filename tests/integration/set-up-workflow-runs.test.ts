import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { makeCertificate } from '../support/certificates'
import { CLOUDFLARE, standInCloudflare } from '../support/cloudflare-api'
import type { Asked, Known } from '../support/cloudflare-api'
import { copyRepository } from '../support/terminal'
import { temporaryFolders } from '../support/temporary'
import { applies, inside, jobsOf, readWorkflow, runJob, stepsOf, words } from '../support/workflow'

const SLOW = 90_000
const { PATH = '', HOME = '' } = process.env

/** Has signs that an address must spell differently, and a shell would trip over. */
const PASSWORD = `coconut/husk@19%74$HOME"'`
const POOLER = 'aws-1-ap-south-1.pooler.supabase.com'
const DIRECT = 'db.madeupproject.supabase.co'
const poolerUrl = (password = PASSWORD, project = 'madeupproject') =>
  `postgresql://postgres.${project}:${encodeURIComponent(password)}@${POOLER}:6543/postgres`

const origin = { scheme: 'postgres', host: DIRECT, port: 5432, database: 'postgres', user: 'postgres' }
const throughPooler = { ...origin, host: POOLER, user: 'postgres.madeupproject' }

describe('setting up', () => {
  const newFolder = temporaryFolders()
  let house = ''
  let cloudflare: ReturnType<typeof standInCloudflare>
  let saved: Record<string, string> = {}
  let other = ''

  beforeAll(async () => {
    house = await newFolder()
    cloudflare = standInCloudflare(await newFolder())
    await copyRepository(house, '')
    other = makeCertificate('somebody-else.example.com').cert
    saved = {
      CLOUDFLARE_SETUP_TOKEN: CLOUDFLARE.token,
      CLOUDFLARE_ACCOUNT_ID: CLOUDFLARE.account,
      DATABASE_URL: poolerUrl(),
      DATABASE_CA: makeCertificate('root.example.com').cert,
      SUPABASE_URL: 'https://madeupproject.supabase.co',
    }
  }, SLOW)

  async function run(secrets: Record<string, string>) {
    const workflow = await readWorkflow('set-up.yml')
    const [job = {}] = jobsOf(workflow)
    const ask = { event: 'workflow_dispatch' as const, secret: (name: string) => secrets[name] ?? '' }
    const { code, output } = runJob(workflow, job, ask, house, { PATH, HOME, ...cloudflare.env })
    const [known, asked] = [await cloudflare.known(), await cloudflare.asked()]
    // Anybody can read what this prints: steps, and yes or no.
    const ids = [...known.certificates, ...known.hyperdrives].map(({ id }) => id)
    const hosts = [POOLER, DIRECT, 'madeupproject', 'gossip', 'pub-made-up', 'pictures.example.com']
    const values = Object.values(secrets).filter((value) => value !== '')
    const never = [...values, PASSWORD, encodeURIComponent(PASSWORD), ...hosts, ...ids]
    for (const secret of never) expect(output.includes(secret), `${secret} was printed`).toBe(false)
    expect(output).not.toMatch(/\b\d{1,3}(?:\.\d{1,3}){3}\b|node:internal|\n\s+at /)
    for (const { argv = [] } of asked) for (const secret of values) expect(argv.join(' ')).not.toContain(secret)
    const did = (method: string, path: RegExp) => asked.filter((one) => one.method === method && path.test(one.path))
    return { code, output, known, asked, did }
  }
  async function setUp(known: Partial<Known> = {}, different: Record<string, string> = {}) {
    await cloudflare.begin({ password: PASSWORD, ...known })
    return run({ ...saved, ...different })
  }
  const written = (asked: Asked[]) => asked.filter(({ method }) => !['GET', undefined].includes(method))

  it('is only ever started by hand, from main, with what was saved for the live app', async () => {
    const workflow = await readWorkflow('set-up.yml')
    const { on } = workflow
    expect(typeof on === 'string' ? [on] : Object.keys(inside(on))).toEqual(['workflow_dispatch'])
    const [job = {}, ...others] = jobsOf(workflow)
    expect(others).toEqual([])
    expect(words(job.environment)).toBe('production')
    const secret = () => 'saved'
    expect(applies(job.if, { event: 'workflow_dispatch', secret })).toBe(true)
    expect(applies(job.if, { event: 'workflow_dispatch', secret, ref: 'refs/heads/pr-99-something' })).toBe(false)
    for (const { run: script } of stepsOf(job)) expect(words(script)).not.toContain('${{')
  })

  it(
    'makes everything that is not there yet, and the connection checks whom it talks to and remembers nothing',
    async () => {
      const { code, output, known, asked } = await setUp()
      expect(code, output).toBe(0)
      expect(known.certificates).toHaveLength(1)
      expect(known.hyperdrives).toMatchObject([
        {
          name: 'anvaya',
          origin,
          caching: { disabled: true },
          mtls: { ca_certificate_id: known.certificates[0]?.id, sslmode: 'verify-full' },
        },
      ])
      const rules = JSON.parse(await readFile(join(house, 'api/r2-cors.json'), 'utf8')) as Record<string, unknown>[]
      expect(known.cors).toEqual(
        rules.map((rule) => ({
          allowed: { origins: rule.AllowedOrigins, methods: rule.AllowedMethods, headers: rule.AllowedHeaders },
          maxAgeSeconds: rule.MaxAgeSeconds,
        })),
      )
      // It waited for the certificate, and not without a pause.
      expect(asked.filter(({ path }) => path === '/hyperdrive/mtls/bind')).toHaveLength(3)
      expect(asked.filter(({ waited = 0 }) => waited >= 1000).length).toBeGreaterThanOrEqual(2)
    },
    SLOW,
  )

  it(
    'can be run again, and makes nothing twice',
    async () => {
      const first = await setUp()
      const again = await run(saved)
      expect(again.code, again.output).toBe(0)
      expect(again.known.certificates).toEqual(first.known.certificates)
      expect(again.known.hyperdrives).toEqual(first.known.hyperdrives)
      expect(again.known.cors).toEqual(first.known.cors)
    },
    SLOW,
  )

  it(
    'corrects a connection that is there with other settings, and leaves every other one alone',
    async () => {
      const wrong = {
        id: 'made-up-hyperdrive-old',
        name: 'anvaya',
        origin: throughPooler,
        caching: { disabled: false },
      }
      const somebodys = { ...wrong, id: 'made-up-hyperdrive-other', name: 'something-else' }
      const { code, output, known } = await setUp({ hyperdrives: [somebodys, wrong] })
      expect(code, output).toBe(0)
      expect(known.hyperdrives).toHaveLength(2)
      expect(known.hyperdrives).toContainEqual(somebodys)
      const ours = known.hyperdrives.find(({ id }) => id === wrong.id)
      expect(ours).toMatchObject({
        name: 'anvaya',
        origin,
        caching: { disabled: true },
        mtls: { sslmode: 'verify-full' },
      })
    },
    SLOW,
  )

  it(
    'uses a new password, which nobody can read back to compare',
    async () => {
      await setUp()
      const known = { ...(await cloudflare.known()), password: 'tamarind-1981' }
      const { code, output } = await setUp(known, { DATABASE_URL: poolerUrl('tamarind-1981') })
      expect(code, output).toBe(0)
    },
    SLOW,
  )

  it.each([2008, 2009, 2010, 2011, 2015])(
    'goes through the pooler when Cloudflare cannot reach the direct address (%i)',
    async (number) => {
      const { code, output, known } = await setUp({ refuses: { [`${DIRECT}:5432`]: number } })
      expect(code, output).toBe(0)
      expect(known.hyperdrives).toMatchObject([
        { name: 'anvaya', origin: throughPooler, caching: { disabled: true }, mtls: { sslmode: 'verify-full' } },
      ])
    },
    SLOW,
  )

  it(
    'says so when neither address can be reached, and when the password is wrong, which it tries only once',
    async () => {
      const refuses = { [`${DIRECT}:5432`]: 2010, [`${POOLER}:5432`]: 2010 }
      const unreachable = await setUp({ refuses })
      expect(unreachable.code).not.toBe(0)
      expect(unreachable.output).toMatch(/reach/)
      expect(unreachable.known.hyperdrives).toEqual([])

      const refused = await setUp({ password: 'another-one' })
      expect(refused.code).not.toBe(0)
      expect(refused.output).toMatch(/password/)
      expect(refused.output).toContain('DATABASE_URL')
      expect(refused.did('POST', /configs/)).toHaveLength(1)
    },
    SLOW,
  )

  it(
    'finds the right certificate again, and never takes another one for it',
    async () => {
      const certificates = [{ id: 'made-up-certificate-old', name: 'anvaya-database', ca: true, certificates: other }]
      const { code, output, known } = await setUp({ certificates })
      expect(code, output).toBe(0)
      expect(known.certificates).toHaveLength(2)
      expect(known.certificates[0]).toEqual(certificates[0])
      expect(known.hyperdrives[0]?.mtls?.ca_certificate_id).toBe(known.certificates[1]?.id)
      const again = await run(saved)
      expect(again.code, again.output).toBe(0)
      expect(again.known.certificates).toEqual(known.certificates)
    },
    SLOW,
  )

  it(
    'does not wait for ever for the certificate',
    async () => {
      const { code, output, asked, did } = await setUp({ pendingFor: 1_000_000 })
      expect(code).not.toBe(0)
      expect(output).toMatch(/again/)
      const waited = asked.reduce((sum, one) => sum + (one.waited ?? 0), 0)
      expect(waited).toBeGreaterThanOrEqual(3 * 60_000)
      expect(waited).toBeLessThanOrEqual(15 * 60_000)
      expect(did('POST', /configs/)).toEqual([])
    },
    SLOW,
  )

  it.each([
    ['remembers answers', { savesInstead: { caching: { disabled: false } } }],
    ['does not check whom it talks to', { savesInstead: { mtls: { sslmode: 'require' } } }],
    ['goes somewhere else', { savesInstead: { origin: { ...origin, host: 'elsewhere.example.com' } } }],
  ] satisfies [string, Partial<Known>][])(
    'reads back what was saved, and is not content with a connection that %s',
    async (_what, known) => {
      expect((await setUp(known)).code).not.toBe(0)
    },
    SLOW,
  )

  it.each([
    ['is open to everybody', { isPublic: true }, /public/],
    ['has an address of its own', { domains: [{ domain: 'pictures.example.com', enabled: true }] }, /public/],
    ['is not there', { buckets: [] }, /bucket/],
    ['did not take the rule', { keepsOldRules: true }, /website/],
  ] satisfies [string, Partial<Known>, RegExp][])(
    'says so when the bucket %s',
    async (_what, known, says) => {
      const { code, output } = await setUp(known)
      expect(code).not.toBe(0)
      expect(output).toMatch(says)
    },
    SLOW,
  )

  it(
    'says what was not saved, only its name, and asks Cloudflare nothing',
    async () => {
      for (const missing of Object.keys(saved)) {
        const { code, output, asked } = await setUp({}, { [missing]: '' })
        expect(code, missing).not.toBe(0)
        expect(output).toContain(missing)
        for (const name of Object.keys(saved)) if (name !== missing) expect(output).not.toContain(name)
        expect(asked, missing).toEqual([])
      }
    },
    SLOW,
  )

  it.each([
    ['DATABASE_URL', 'not an address'],
    ['DATABASE_URL', 'postgresql://postgres:%zz@db.madeupproject.supabase.co:5432/postgres'],
    ['DATABASE_URL', poolerUrl(PASSWORD, 'anotherproject')],
    ['SUPABASE_URL', 'madeupproject'],
    ['SUPABASE_URL', 'https://madeupproject.example.com'],
    ['DATABASE_CA', 'not a certificate'],
  ])(
    'says so when %s cannot be right, and changes nothing',
    async (name, value) => {
      const { code, output, asked } = await setUp({}, { [name]: value })
      expect(code).not.toBe(0)
      expect(output).toContain(name)
      expect(written(asked)).toEqual([])
    },
    SLOW,
  )

  it(
    'takes only one certificate, as Cloudflare does',
    async () => {
      const { code, output, asked } = await setUp({}, { DATABASE_CA: `${saved.DATABASE_CA ?? ''}${other}` })
      expect(code).not.toBe(0)
      expect(output).toContain('DATABASE_CA')
      expect(written(asked)).toEqual([])
    },
    SLOW,
  )

  it(
    'says so when the token is not the right one, and when nobody answers',
    async () => {
      const refused = await setUp({ token: 'another-token' })
      expect(refused.code).not.toBe(0)
      expect(refused.output).toContain('CLOUDFLARE_SETUP_TOKEN')
      const silent = await setUp({ silent: true })
      expect(silent.code).not.toBe(0)
    },
    SLOW,
  )
})
