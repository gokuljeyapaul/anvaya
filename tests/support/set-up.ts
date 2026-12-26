import { readdir } from 'node:fs/promises'
import { beforeAll, expect } from 'vitest'
import { makeCertificate } from './certificates'
import { CLOUDFLARE, standInCloudflare } from './cloudflare-api'
import type { Asked, Known } from './cloudflare-api'
import { SUPABASE, SUPABASE_SETTINGS } from './supabase'
import { copyRepository } from './terminal'
import { temporaryFolders } from './temporary'
import { jobsOf, readWorkflow, runJob } from './workflow'

export const SLOW = 90_000
const { PATH = '', HOME = '' } = process.env

/** Has signs that an address must spell differently, and a shell would trip over. */
export const PASSWORD = `coconut/husk@19%74$HOME"'`
export const POOLER = 'aws-1-ap-south-1.pooler.supabase.com'
export const DIRECT = 'db.madeupproject.supabase.co'
export const poolerUrl = (password = PASSWORD, project = 'madeupproject') =>
  `postgresql://postgres.${project}:${encodeURIComponent(password)}@${POOLER}:6543/postgres`

export const origin = { scheme: 'postgres', host: DIRECT, port: 5432, database: 'postgres', user: 'anvaya_app' }
export const throughPooler = { ...origin, host: POOLER, user: 'anvaya_app.madeupproject' }

/** What changed something at Cloudflare. */
export const written = (asked: Asked[]) => asked.filter(({ method }) => !['GET', undefined].includes(method))

/** Runs the workflow that sets everything up, in a copy of this repository and against made-up services. */
export function settingUp() {
  const newFolder = temporaryFolders()
  let cloudflare: ReturnType<typeof standInCloudflare>
  let path = ''
  let scratch = ''
  const at = { house: '', saved: {} as Record<string, string> }

  beforeAll(async () => {
    at.house = await newFolder()
    scratch = await newFolder()
    cloudflare = standInCloudflare(await newFolder())
    path = await cloudflare.psqlIn(PATH)
    await copyRepository(at.house, '')
    at.saved = {
      CLOUDFLARE_SETUP_TOKEN: CLOUDFLARE.token,
      CLOUDFLARE_ACCOUNT_ID: CLOUDFLARE.account,
      DATABASE_URL: poolerUrl(),
      DATABASE_CA: makeCertificate('root.example.com').cert,
      ...SUPABASE_SETTINGS,
    }
  }, SLOW)

  async function run(secrets = at.saved) {
    const workflow = await readWorkflow('set-up.yml')
    const [job = {}] = jobsOf(workflow)
    const ask = { event: 'workflow_dispatch' as const, secret: (name: string) => secrets[name] ?? '' }
    const { code, output } = runJob(workflow, job, ask, at.house, {
      PATH: path,
      HOME,
      TMPDIR: scratch,
      ...cloudflare.env,
    })
    expect(await readdir(scratch), 'what the scripts left behind').toEqual([])
    const [known, asked, told] = [await cloudflare.known(), await cloudflare.asked(), await cloudflare.told()]
    const made = asked.flatMap(
      ({ sent }) => (sent as { origin?: { password?: string } } | undefined)?.origin?.password ?? [],
    )
    // Anybody can read what this prints: steps, and yes or no.
    const ids = [...known.certificates, ...known.hyperdrives].map(({ id }) => id)
    const hosts = [POOLER, DIRECT, 'madeupproject', 'gossip', 'pub-made-up', 'pictures.example.com']
    const values = Object.values(secrets).filter((value) => value !== '')
    const never = [...values, ...made, PASSWORD, encodeURIComponent(PASSWORD), ...hosts, ...ids]
    for (const secret of never) expect(output.includes(secret), `${secret} was printed`).toBe(false)
    expect(output).not.toMatch(/SCRAM-SHA|\b\d{1,3}(?:\.\d{1,3}){3}\b|node:internal|\n\s+at /)
    // Every program on the machine may see how another one was started.
    for (const { argv = [] } of [...asked, ...told]) {
      for (const secret of [...values, ...made, PASSWORD]) expect(argv.join(' ')).not.toContain(secret)
      expect(argv.join(' ')).not.toContain('SCRAM-SHA')
    }
    const did = (method: string, path: RegExp) => asked.filter((one) => one.method === method && path.test(one.path))
    return { code, output, known, asked, told, made, did }
  }
  async function setUp(known: Partial<Known> = {}, different: Record<string, string> = {}) {
    await cloudflare.begin({ password: PASSWORD, supabaseKey: SUPABASE.secretKey, ...known })
    return run({ ...at.saved, ...different })
  }
  return { at, run, setUp, known: () => cloudflare.known() }
}
