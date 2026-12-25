import { beforeAll, expect } from 'vitest'
import { makeCertificate } from './certificates'
import { CLOUDFLARE, standInCloudflare } from './cloudflare-api'
import type { Known } from './cloudflare-api'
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

/** Runs the workflow "Set up" as GitHub would, beside a made-up Cloudflare and a made-up psql. */
export function settingUp() {
  const newFolder = temporaryFolders()
  let house = ''
  let cloudflare: ReturnType<typeof standInCloudflare>
  let saved: Record<string, string> = {}
  let other = ''
  let path = ''

  beforeAll(async () => {
    house = await newFolder()
    cloudflare = standInCloudflare(await newFolder())
    path = await cloudflare.psqlIn(PATH)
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
    const { code, output } = runJob(workflow, job, ask, house, { PATH: path, HOME, ...cloudflare.env })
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
    await cloudflare.begin({ password: PASSWORD, ...known })
    return run({ ...saved, ...different })
  }
  return { run, setUp, cloudflare: () => cloudflare, saved: () => saved, other: () => other, house: () => house }
}
