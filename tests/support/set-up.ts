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

/** What changed something at Cloudflare. */
export const written = (asked: Asked[]) => asked.filter(({ method }) => !['GET', undefined].includes(method))

/** Runs the workflow that sets everything up, in a copy of this repository and against made-up services. */
export function settingUp() {
  const newFolder = temporaryFolders()
  let cloudflare: ReturnType<typeof standInCloudflare>
  const at = { house: '', saved: {} as Record<string, string> }

  beforeAll(async () => {
    at.house = await newFolder()
    cloudflare = standInCloudflare(await newFolder())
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
    const { code, output } = runJob(workflow, job, ask, at.house, { PATH, HOME, ...cloudflare.env })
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
    await cloudflare.begin({ password: PASSWORD, supabaseKey: SUPABASE.secretKey, ...known })
    return run({ ...at.saved, ...different })
  }
  return { at, run, setUp, known: () => cloudflare.known() }
}
