import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { CLOUDFLARE, standInCloudflare } from '../support/cloudflare-api'
import type { Hyperdrive, Known } from '../support/cloudflare-api'
import { LIVE_SECRETS } from '../support/live'
import { copyRepository } from '../support/terminal'
import { temporaryFolders } from '../support/temporary'
import { textOf } from '../support/workflow'

const SLOW = 60_000
const { PATH = '', HOME = '' } = process.env
const ours: Hyperdrive = {
  id: 'made-up-hyperdrive-id',
  name: 'anvaya',
  origin: { host: 'db.madeup.supabase.co', port: 5432, database: 'postgres', scheme: 'postgres', user: 'anvaya_app' },
  caching: { disabled: true },
  mtls: { ca_certificate_id: 'made-up-certificate', sslmode: 'verify-full' },
}
const somebodys = { ...ours, id: 'made-up-other-id', name: 'anvaya-try-out' }

describe('a release finds its connection by name', () => {
  const newFolder = temporaryFolders()
  let house = ''
  let cloudflare: ReturnType<typeof standInCloudflare>

  beforeAll(async () => {
    house = await newFolder()
    cloudflare = standInCloudflare(await newFolder())
    await copyRepository(house, '')
  }, SLOW)

  async function run(script: string, known: Partial<Known>, ...args: string[]) {
    return runWith({}, script, known, ...args)
  }
  async function runWith(more: Record<string, string>, script: string, known: Partial<Known>, ...args: string[]) {
    await cloudflare.begin(known)
    const env = {
      CLOUDFLARE_API_TOKEN: CLOUDFLARE.token,
      CLOUDFLARE_ACCOUNT_ID: CLOUDFLARE.account,
      ...LIVE_SECRETS,
      ...more,
    }
    const { status, stdout, stderr } = spawnSync(process.execPath, [join('scripts', script), ...args], {
      cwd: house,
      env: { PATH, HOME, ...cloudflare.env, ...env },
      encoding: 'utf8',
      input: '',
      timeout: 30_000,
    })
    const output = stdout + stderr
    expect(output).not.toMatch(/made-?up|gossip|supabase\.co/)
    return { code: status, output, asked: await cloudflare.asked() }
  }
  const CHECK = 'check-hyperdrive.js'
  const PREPARE = 'prepare-release.js'

  it(
    'looks at the one called anvaya, and changes nothing',
    async () => {
      const good = await run(CHECK, { hyperdrives: [somebodys, ours] })
      expect(good.code, good.output).toBe(0)
      expect(good.asked.map(({ method }) => method)).toEqual(['GET'])
      const unsafe = { ...ours, caching: { disabled: false } }
      expect((await run(CHECK, { hyperdrives: [somebodys, unsafe] })).code).toBe(1)
      // Nobody releases an app that could change or drop every table.
      for (const user of ['postgres', 'postgres.madeup', 'supabase_admin', 'not_anvaya_app']) {
        const owner = { ...ours, origin: { ...ours.origin, user } }
        expect((await run(CHECK, { hyperdrives: [somebodys, owner] })).code, user).toBe(1)
      }
      const pooled = { ...ours, origin: { ...ours.origin, user: 'anvaya_app.madeup' } }
      expect((await run(CHECK, { hyperdrives: [somebodys, pooled] })).code).toBe(0)
    },
    SLOW,
  )

  it.each([
    ['there is none', { hyperdrives: [somebodys] }],
    ['there are two', { hyperdrives: [ours, { ...ours, id: 'made-up-twin-id' }] }],
    ['Cloudflare refuses', { hyperdrives: [ours], token: 'another-token' }],
    ['Cloudflare does not answer', { hyperdrives: [ours], silent: true }],
  ] satisfies [string, Partial<Known>][])(
    'goes no further when %s',
    async (_why, known) => {
      const looked = await run(CHECK, known)
      expect(looked.code).toBe(1)
      expect(looked.output).toContain('Hyperdrive')
      expect((await run(PREPARE, known, 'api/wrangler.none.json', 'none.json')).code).toBe(1)
      await expect(readFile(join(house, 'none.json'))).rejects.toThrow('ENOENT')
    },
    SLOW,
  )

  it(
    'puts its id into the settings, and nobody has to save it',
    async () => {
      const { code, output } = await run(
        PREPARE,
        { hyperdrives: [somebodys, ours] },
        'api/wrangler.some.json',
        'some.json',
      )
      expect(code, output).toBe(0)
      const settings = JSON.parse(await readFile(join(house, 'api/wrangler.some.json'), 'utf8')) as {
        secrets: { required: string[] }
      }
      // Taking it away on GitHub has to take it away there too.
      expect(settings.secrets.required).toContain('ADMINS')
      expect(settings).toMatchObject({ hyperdrive: [{ binding: 'HYPERDRIVE', id: ours.id }] })
      expect(JSON.parse(await readFile(join(house, 'some.json'), 'utf8'))).toEqual({ ...LIVE_SECRETS, ADMINS: 'none' })
      expect(await textOf('deploy.yml')).not.toContain('HYPERDRIVE_ID')
    },
    SLOW,
  )

  it(
    'names the admins as they were saved, and nobody when that is badly written, without saying what it was',
    async () => {
      const ids = [crypto.randomUUID(), crypto.randomUUID()].join(',')
      const sent = async (ADMINS: string) => {
        const { code, output } = await runWith(
          { ADMINS },
          PREPARE,
          { hyperdrives: [ours] },
          'api/wrangler.a.json',
          'a.json',
        )
        expect(code, output).toBe(0)
        const secrets = JSON.parse(await readFile(join(house, 'a.json'), 'utf8')) as { ADMINS: string }
        return { ADMINS: secrets.ADMINS, output }
      }
      expect(await sent(ids)).toEqual({ ADMINS: ids, output: '' })
      expect(await sent('')).toEqual({ ADMINS: 'none', output: '' })
      const wrong = await sent('arjun@example.com')
      expect(wrong.ADMINS).toBe('none')
      expect(wrong.output).toContain('ADMINS is badly written')
      expect(wrong.output).not.toContain('arjun')
    },
    SLOW,
  )
})
