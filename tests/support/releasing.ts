import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeAll } from 'vitest'
import { releaseOf, standInGitHub } from './releases-on-github'
import type { OnGitHub } from './releases-on-github'
import { makesHistory } from './release-history'
import { temporaryFolders } from './temporary'
import { inside, readWorkflow, runJob, runWorkflow } from './workflow'
import type { Asked, Went } from './workflow'

export const SLOW = 90_000
const { PATH = '', HOME = '' } = process.env
const WELL: Record<string, Went> = {
  regression: { result: 'success', outputs: { tests: '4321' } },
  design: { result: 'success' },
  'live-test': { result: 'success', outputs: { journeys: '60' } },
}

/** Runs the workflows Release and Deploy on this machine, with a small history and a made-up GitHub. */
export function releasesHere() {
  const newFolder = temporaryFolders()
  let house = ''
  let github: ReturnType<typeof standInGitHub>
  let history: Awaited<ReturnType<typeof makesHistory>>
  let [first, merged, wall] = ['', '', '']

  beforeAll(async () => {
    house = await newFolder()
    github = standInGitHub(await newFolder())
    history = await makesHistory(house)
    first = history.head()
    history.git('tag', 'v0.1.0')
    merged = await history.merges(7, 'Look @everybody at #1 <b>', {
      'db/migrations/0002_a_title.sql': '-- What they call it.\nalter table person add column title text;\n',
      'api/src/access/x.ts': '',
      'api/wrangler.jsonc':
        '{ "secrets": { "required": ["OLD_KEY", "NEW_KEY"] }, "vars": { "MOST": "6", "WEB_ORIGIN": "https://anvaya.dabll.ing" } }',
    })
    wall = await history.merges(8, 'Fix the clock', { 'web/src/clock.ts': '' })
  }, SLOW)

  const base = () => ({ PATH, HOME, ...github.env })
  /** What the job that plays the app leaves behind. */
  const filmed = async (files: Record<string, string | Uint8Array>) => {
    const folder = join(github.env.RUNNER_TEMP, 'film')
    await rm(folder, { recursive: true, force: true })
    await mkdir(folder)
    for (const [name, content] of Object.entries(files)) await writeFile(join(folder, name), content)
  }
  /** What the pull request that was merged last says in online.json. */
  const chooses = async (design: string, front: string) => {
    await writeFile(join(house, 'online.json'), JSON.stringify({ design, front }))
    if (design === 'lamp') await mkdir(join(house, 'web-lamp'), { recursive: true })
  }
  const asks = (more: Partial<Asked>): Asked => ({
    event: 'workflow_dispatch',
    secret: () => 'a-made-up-key',
    sha: wall,
    temp: github.env.RUNNER_TEMP,
    ...more,
    inputs: { what: 'release', version: '', phones: 'false', tamil: 'false', ...more.inputs },
  })
  /** Comparing needs two real copies, so it is tried in release-compatible.test.ts. */
  async function release(
    more: Partial<Asked> = {},
    known: Partial<OnGitHub> = {},
    compatible: Went['result'] = 'success',
  ) {
    await github.begin(known)
    const workflow = await readWorkflow('release.yml')
    const jobs = inside(workflow.jobs)
    const called = { needs: 'begin', uses: './.github/workflows/made-up.yml' }
    const asked = asks({ ...more, needs: { ...WELL, compatible: { result: compatible }, ...more.needs } })
    const ran = runWorkflow(
      { ...workflow, jobs: { ...jobs, design: called, compatible: called } },
      asked,
      house,
      base(),
    )
    const { changes, ...on } = await github.known()
    const summary = Object.values(ran)
      .map((one) => one.summary)
      .join('\n')
    return { ran, changes, summary, on, isRed: Object.values(ran).some(({ code }) => code !== 0) }
  }
  const LAST = () => ({
    releases: [releaseOf('v0.1.0', first, { name: 'v0.1.0: live', prerelease: false })],
    tags: { 'v0.1.0': first },
  })

  async function deployJob(name: string, more: Partial<Asked>, known: Partial<OnGitHub>, file = 'deploy.yml') {
    await github.begin(known)
    const workflow = await readWorkflow(file)
    const ran = runJob(workflow, inside(inside(workflow.jobs)[name]), asks(more), house, base())
    const { changes, releases } = await github.known()
    return { ...ran, changes, releases, names: releases.map((one) => one.name) }
  }

  return { release, deployJob, filmed, chooses, LAST, history: () => history, commits: () => ({ first, merged, wall }) }
}
