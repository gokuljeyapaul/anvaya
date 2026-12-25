import { chmod, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { CLOUDFLARE, standInCloudflare } from '../support/cloudflare-api'
import type { Known } from '../support/cloudflare-api'
import { copyRepository } from '../support/terminal'
import { temporaryFolders } from '../support/temporary'
import { jobsOf, readWorkflow, runJob } from '../support/workflow'
import type { Asked } from '../support/workflow'

const SLOW = 90_000
const HOST = 'anvaya.dabll.ing'
const PUBLISH = 'wrangler deploy --config teaser/wrangler.jsonc'
const SAVED: Record<string, string> = {
  CLOUDFLARE_ACCOUNT_ID: CLOUDFLARE.account,
  CLOUDFLARE_API_TOKEN: CLOUDFLARE.token,
}
const { PATH = '', HOME = '' } = process.env

/** Stands in for npx and curl. Nothing leaves this machine. */
const STAND_IN = `#!/bin/sh
folder=$(dirname "$0")
echo "$(basename "$0") $*" >> "$folder/ran"
case "$(basename "$0") $*" in *"$(cat "$folder/fails")"*) exit 22;; esac
`

describe('the teaser', () => {
  const newFolder = temporaryFolders()
  let [house, tools] = ['', '']
  let cloudflare: ReturnType<typeof standInCloudflare>

  beforeAll(async () => {
    ;[house, tools] = [await newFolder(), await newFolder()]
    cloudflare = standInCloudflare(await newFolder())
    await copyRepository(house, '')
    await mkdir(join(house, 'teaser'))
    await cp(fileURLToPath(new URL('../../teaser/', import.meta.url)), join(house, 'teaser'), { recursive: true })
    for (const name of ['npx', 'curl']) {
      await writeFile(join(tools, name), STAND_IN)
      await chmod(join(tools, name), 0o755)
    }
  }, SLOW)

  interface Plan {
    known?: Partial<Known>
    saved?: Record<string, string>
    TEASER?: string
    ref?: string
    fails?: string
    event?: Asked['event']
  }
  async function publish({ known = {}, saved = SAVED, TEASER = 'on', fails = 'nothing', ...more }: Plan = {}) {
    await rm(join(tools, 'ran'), { force: true })
    await writeFile(join(tools, 'fails'), fails)
    await cloudflare.begin(known)
    const workflow = await readWorkflow('teaser.yml')
    const [job = {}] = jobsOf(workflow)
    const variable = (name: string) => (name === 'TEASER' ? TEASER : '')
    const asked: Asked = { event: 'push', ...more, secret: (name) => saved[name] ?? '', variable }
    const env = { PATH: `${tools}${delimiter}${PATH}`, HOME, ...cloudflare.env }
    const done = runJob(workflow, job, asked, house, env)
    for (const value of [...Object.values(SAVED), 'gossip']) expect(done.output).not.toContain(value)
    const ran = (await readFile(join(tools, 'ran'), 'utf8').catch(() => '')).split('\n').filter((one) => one !== '')
    return {
      ...done,
      ran,
      changes: (await cloudflare.asked()).filter(({ method }) => ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)),
      looked: (await cloudflare.asked()).length,
      whose: (await cloudflare.known()).addresses,
    }
  }
  const at = (service: string) => ({ addresses: [{ hostname: HOST, service }] })
  const OURS = at('anvaya-teaser').addresses

  it(
    'is published, gets the address when nobody has it, and is then asked for',
    async () => {
      const { code, output, ran, whose } = await publish()
      expect(code, output).toBe(0)
      expect(whose).toEqual(OURS)
      expect(ran).toHaveLength(2)
      expect(ran[0]).toContain(PUBLISH)
      expect(ran[1]).toMatch(/^curl .*--fail.* https:\/\/anvaya\.dabll\.ing\/$/)
    },
    SLOW,
  )

  it(
    'leaves the address alone once it has it, also beside others in the account',
    async () => {
      const addresses = [{ hostname: 'shop.dabll.ing', service: 'shop' }, ...OURS]
      const { code, output, changes, whose } = await publish({ known: { addresses }, event: 'workflow_dispatch' })
      expect(code, output).toBe(0)
      expect([changes, whose]).toEqual([[], addresses])
    },
    SLOW,
  )

  it.each(['anvaya', 'shop'])(
    'never takes the address from another Worker: %s',
    async (other) => {
      const { code, output, ran, changes, whose } = await publish({ known: at(other) })
      expect(code).not.toBe(0)
      expect(output).toContain('TEASER')
      expect([changes, whose]).toEqual([[], at(other).addresses])
      expect(ran.filter((one) => one.startsWith('curl'))).toEqual([])
    },
    SLOW,
  )

  it.each([
    ['the app takes it at that very moment', { takenMeanwhile: 'anvaya' }, 'anvaya'],
    ['there is a DNS record with that name', { dnsRecords: [HOST] }, undefined],
  ] satisfies [string, Partial<Known>, string | undefined][])(
    'lets Cloudflare refuse when %s',
    async (_when, known, holder) => {
      const { code, whose } = await publish({ known })
      expect(code).not.toBe(0)
      expect(whose[0]?.service).toBe(holder)
    },
    SLOW,
  )

  it(
    'takes nothing when Cloudflare doesn’t say whose it is',
    async () => {
      const { code, changes } = await publish({ known: { silent: true } })
      expect([code === 0, changes]).toEqual([false, []])
    },
    SLOW,
  )

  it(
    'needs only two secrets, and names whichever is missing before anything else',
    async () => {
      for (const missing of Object.keys(SAVED)) {
        const { code, output, ran, looked } = await publish({ saved: { ...SAVED, [missing]: '' } })
        expect(code).not.toBe(0)
        expect(Object.keys(SAVED).filter((name) => output.includes(name))).toEqual([missing])
        expect([ran, looked]).toEqual([[], 0])
      }
    },
    SLOW,
  )

  it(
    'does nothing at all unless it is switched on, and only on main',
    async () => {
      for (const plan of [{ TEASER: '' }, { TEASER: 'off' }, { ref: 'refs/heads/web-page' }]) {
        expect(await publish(plan)).toMatchObject({ ran: [], looked: 0, code: 0 })
      }
    },
    SLOW,
  )

  it.each([PUBLISH, 'curl'])(
    'says so when this fails: %s',
    async (fails) => {
      const { code, changes } = await publish({ fails })
      expect(code).not.toBe(0)
      if (fails === PUBLISH) expect(changes).toEqual([])
    },
    SLOW,
  )
})
