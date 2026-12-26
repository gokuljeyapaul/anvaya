import { chmod, readFile, rm, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { beforeAll, beforeEach, expect } from 'vitest'
import { standInCloudflare } from './cloudflare-api'
import type { Hyperdrive, Known } from './cloudflare-api'
import { LIVE_SECRETS } from './live'
import { copyRepository } from './terminal'
import { temporaryFolders } from './temporary'
import { inside, readWorkflow, runJob } from './workflow'

export const SLOW = 90_000
const COMMIT = 'c'.repeat(40)
export const HEALTH = 'https://anvaya.dabll.ing/api/health'
const { PATH = '', HOME = '' } = process.env

/** What a person saved in GitHub, in the environment called production. Made up. */
export const TO_THE_WORKER = { ...LIVE_SECRETS, SUPABASE_SECRET_KEY: `sb_secret_$HOME"'\`id\`\\n-made-up` }
const FOR_THE_DATABASE = {
  DATABASE_URL: 'postgresql://postgres.madeupproject:coconut-husk@pooler.example.com:6543/postgres',
  DATABASE_CA: '-----BEGIN CERTIFICATE-----\nbWFkZSB1cA==\n-----END CERTIFICATE-----',
}
const FOR_CLOUDFLARE = {
  CLOUDFLARE_API_TOKEN: 'made-up-cloudflare-token',
  CLOUDFLARE_ACCOUNT_ID: 'made-up-cloudflare-account',
}
export const SAVED: Record<string, string> = { ...TO_THE_WORKER, ...FOR_THE_DATABASE, ...FOR_CLOUDFLARE }
export const FOR_EMAIL = { RESEND_API_KEY: 're_made_up_key', EMAIL_FROM: 'Anvaya <hello@anvaya.test>' }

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
if (fails && what.includes(fails)) process.exit(JSON.parse(read(join(__dirname, 'plan'))).code ?? 22)
if (what.startsWith('git')) console.log(JSON.parse(read(join(__dirname, 'plan'))).tagAt + '\\trefs/tags/v0.2.0')
if (what.startsWith('curl')) console.log(JSON.stringify(JSON.parse(read(join(__dirname, 'plan'))).health))
`
export const CONNECTED: Hyperdrive = {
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

/** Runs the job of Deploy that knows what is live, on this machine, with nothing real around it. */
export function deploysHere() {
  const newFolder = temporaryFolders()
  let [house, tools] = ['', '']
  let cloudflare: ReturnType<typeof standInCloudflare>

  beforeAll(async () => {
    ;[house, tools] = [await newFolder(), await newFolder()]
    cloudflare = standInCloudflare(await newFolder())
    await copyRepository(house, '')
    for (const name of ['npm', 'npx', 'curl', 'sleep', 'git']) {
      await writeFile(join(tools, name), STAND_IN)
      await chmod(join(tools, name), 0o755)
    }
  }, SLOW)
  beforeEach(() => rm(join(tools, 'ran'), { force: true }))

  return async function release({
    saved = SAVED,
    variables = {},
    known = {},
    tagAt = COMMIT,
    health = { ok: true, version: 'v0.2.0', deployment: '123-1' },
    back = '',
    before = '',
    chosenAt = '1',
    ...plan
  }: {
    saved?: Record<string, string>
    variables?: Record<string, string>
    fails?: string
    known?: Partial<Known>
    /** Where the tag is by now. */
    tagAt?: string
    health?: unknown
    /** Set when an older release is put online again. */
    back?: string
    /** What was live when it was chosen, and at which try of the run that was. */
    before?: string
    chosenAt?: string
    /** The exit code of what fails. */
    code?: number
  } = {}) {
    await rm(join(tools, 'ran'), { force: true })
    await writeFile(join(tools, 'plan'), JSON.stringify({ ...plan, tagAt, health }))
    await cloudflare.begin({ token: FOR_CLOUDFLARE.CLOUDFLARE_API_TOKEN, hyperdrives: [CONNECTED], ...known })
    const workflow = await readWorkflow('deploy.yml')
    const job = inside(inside(workflow.jobs).deploy)
    const chosen = { version: 'v0.2.0', commit: COMMIT, back, before, attempt: chosenAt, live: 'went well' }
    const { code, output, outputs, summary } = runJob(
      workflow,
      job,
      {
        event: 'workflow_dispatch',
        secret: (name) => saved[name] ?? '',
        variable: (name) => variables[name] ?? '',
        needs: { choose: { result: 'success', outputs: chosen } },
      },
      house,
      { PATH: `${tools}${delimiter}${PATH}`, HOME, GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1', ...cloudflare.env },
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
    const answering = (await cloudflare.known()).answering
    return { code, output, outputs, summary, answering, ran, looked, at, one: (part: string) => ran[at(part)] }
  }
}
