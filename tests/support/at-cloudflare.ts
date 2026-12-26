import { spawnSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { convertV4MiniflareOptions, Miniflare, Response as LocalResponse } from 'miniflare'
import type { Request as LocalRequest } from 'miniflare'
import { afterAll, expect, vi } from 'vitest'
import { unstable_getMiniflareWorkerOptions as readWorker } from 'wrangler'
import { CLOUDFLARE, standInCloudflare } from './cloudflare-api'
import { createTestDatabase } from './database'
import { LIVE_SECRETS } from './live'
import { startsPoolers } from './pooler'
import { createStandInR2 } from './r2'
import { createStandInResend } from './resend'
import { createStandInSarvam } from './sarvam'
import { createStandInSupabase } from './supabase'
import { copyRepository } from './terminal'
import { temporaryFolders } from './temporary'
import { outsideWith } from './worker'

const HYPERDRIVE = {
  ...{ id: 'made-up-hyperdrive-id', name: 'anvaya' },
  origin: {
    host: 'pooler.example.com',
    port: 6543,
    database: 'postgres',
    scheme: 'postgres',
    user: 'anvaya_app.madeup',
  },
}

/** The step of a release that puts together what is uploaded. */
async function prepares(house: string, newFolder: () => Promise<string>) {
  const cloudflare = standInCloudflare(await newFolder())
  await cloudflare.begin({ hyperdrives: [HYPERDRIVE] })
  const { PATH = '', HOME = '' } = process.env
  const keys = { CLOUDFLARE_API_TOKEN: CLOUDFLARE.token, CLOUDFLARE_ACCOUNT_ID: CLOUDFLARE.account, ...LIVE_SECRETS }
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ['scripts/prepare-release.js', 'api/wrangler.release.json', join(await newFolder(), 'secrets.json')],
    { cwd: house, encoding: 'utf8', env: { PATH, HOME, ...cloudflare.env, ...keys } },
  )
  expect(status, stdout + stderr).toBe(0)
}

interface Uploaded {
  /** What online.json says. */
  choice: { design: string; front: 'teaser' | 'design' }
  /** Puts the website where the build would. */
  website: (folder: string) => Promise<unknown>
  /** To be opened by a browser, with this in place of a certificate from Cloudflare. */
  shown?: { httpsKey: string; httpsCert: string }
}

/** What would be uploaded, run by the same program that runs it at Cloudflare. */
export function runsAtCloudflare() {
  const newFolder = temporaryFolders()
  const startPooler = startsPoolers()
  const closing: (() => Promise<void>)[] = []
  afterAll(async () => {
    vi.unstubAllEnvs()
    await Promise.all(closing.map((close) => close()))
  })
  return async ({ choice, website, shown }: Uploaded) => {
    const house = await newFolder()
    const secrets = Object.entries(LIVE_SECRETS).map(([name, value]) => `${name}=${value}`)
    await copyRepository(house, secrets.join('\n'))
    await writeFile(join(house, 'online.json'), JSON.stringify(choice))
    await mkdir(join(house, 'dist/website'), { recursive: true })
    await website(join(house, 'dist/website'))
    await prepares(house, newFolder)
    const { status, stdout, stderr } = spawnSync(
      'npx',
      ['wrangler', 'deploy', '--dry-run', '--config', 'api/wrangler.release.json', '--outdir', 'built'],
      { cwd: house, encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }, timeout: 60_000 },
    )
    expect(status, stdout + stderr).toBe(0)

    const pooler = await startPooler(await createTestDatabase(), 'plain')
    const supabase = createStandInSupabase()
    const strays: string[] = []
    const [r2, sarvam, resend] = [createStandInR2(), createStandInSarvam(), createStandInResend()]
    const outside = outsideWith({ supabase, r2, sarvam, resend }, strays)
    vi.stubEnv('CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE', pooler.url())
    const { workerOptions } = readWorker(join(house, 'api/wrangler.release.json'))
    // It is built already.
    delete workerOptions.modulesRules
    const passOn = async (request: LocalRequest) => {
      const { method, url, headers } = request
      // The stand-ins read words as words, as they get them when nothing is in between.
      const isJson = headers.get('content-type')?.includes('json') ?? false
      const sent = isJson ? await request.text() : await request.arrayBuffer()
      const body = method === 'GET' || method === 'HEAD' ? {} : { body: sent }
      const answer = await outside(url, { method, headers: [...headers], ...body })
      const { status, headers: said } = answer
      return new LocalResponse(await answer.arrayBuffer(), { status, headers: [...said] })
    }
    const cloudflare = new Miniflare(
      convertV4MiniflareOptions({
        ...workerOptions,
        name: 'anvaya',
        modules: true,
        script: await readFile(join(house, 'api/built/index.js'), 'utf8'),
        cf: false,
        outboundService: passOn,
        ...(shown && { ...shown, https: true, host: '127.0.0.1', port: 0 }),
      }),
    )
    closing.push(() => cloudflare.dispose())
    const { WEB_ORIGIN: origin } = workerOptions.bindings as Record<string, string>
    const visit = async (request: Request): Promise<Response> => {
      const { method, url, headers } = request
      const body = method === 'GET' || method === 'HEAD' ? {} : { body: await request.arrayBuffer() }
      const answer = await cloudflare.dispatchFetch(url, { method, headers: [...headers], ...body })
      // An answer without a body can't be made with an empty one.
      return new Response(answer.status === 204 ? null : await answer.arrayBuffer(), {
        status: answer.status,
        // As a list, because an object keeps only one of two cookies.
        headers: [...answer.headers],
      })
    }
    return { cloudflare, origin: origin ?? '', visit, pooler, supabase, r2, strays }
  }
}
