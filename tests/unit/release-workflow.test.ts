import { readFile } from 'node:fs/promises'
import { beforeAll, describe, expect, it } from 'vitest'
import { inside, listIn, readWorkflow, stepsOf, words } from '../support/workflow'
import type { Settings } from '../support/workflow'

const knowsSecrets = (job: Settings) => JSON.stringify(job).includes('secrets.')

describe('a release', () => {
  let jobs: Settings
  let workflow: Settings
  beforeAll(async () => {
    workflow = await readWorkflow('release.yml')
    jobs = inside(workflow.jobs)
  })
  const job = (name: string) => inside(jobs[name])

  it('never knows what is live, and only looks whether the testing place has its keys', () => {
    expect(JSON.stringify(workflow)).not.toMatch(/production|CLOUDFLARE|SARVAM|OLLAMA|RESEND/)
    const trusted = Object.keys(jobs).filter((name) => knowsSecrets(job(name)))
    expect(trusted).toEqual(['testing-place'])
    expect(job('testing-place').environment).toBe('staging')
    // It runs no code of ours, let alone anybody else's.
    expect(stepsOf(job('testing-place')).filter(({ uses }) => uses !== undefined)).toEqual([])
  })

  it('writes in one job, which knows no key and installs nothing', () => {
    const writes = Object.keys(jobs).filter((name) => JSON.stringify(job(name).permissions ?? '').includes('write'))
    expect(workflow.permissions).toEqual({ contents: 'read' })
    expect(writes).toEqual(['publish'])
    const scripts = stepsOf(job('publish')).map(({ run }) => words(run))
    expect(scripts.filter(Boolean)).toEqual(['node scripts/release/publish.js'])
  })

  it('is compared with the commit that was released, wherever the tag is by now', () => {
    const scripts = stepsOf(job('compatible')).map(({ run }) => words(run))
    expect(scripts.find((one) => one.includes('git clone'))).toContain('checkout --quiet "$LAST_COMMIT"')
  })

  it('never puts what somebody typed or wrote into a script', () => {
    for (const { run } of Object.keys(jobs).flatMap((name) => stepsOf(job(name))))
      expect(words(run)).not.toContain('${{')
  })

  it('films exactly the commit that it tests, with no key near it', () => {
    expect(job('film').uses).toBe('./.github/workflows/play.yml')
    expect(job('film').with).toEqual({
      commit: '${{ github.sha }}',
      designs: '${{ needs.begin.outputs.design }}',
      exactly: 'true',
    })
    expect(job('film').secrets).toBeUndefined()
    expect(listIn(job('check').needs)).toContain('film')
  })

  it('has the two jobs that Deploy asks for by their names', async () => {
    const proven = await readFile(new URL('../../scripts/release/proven.js', import.meta.url), 'utf8')
    const asked = [...proven.matchAll(/\bhas\('([^']+)'/g)].map(([, name]) => name)
    expect(asked).toEqual([job('check').name, job('publish').name])
  })

  it('builds the design that goes online, on the same commit and without a key', () => {
    const scripts = stepsOf(job('design')).map(({ run }) => words(run))
    expect(scripts.filter(Boolean)).toEqual(['npm ci --ignore-scripts', 'npm run build:online'])
    expect(listIn(job('check').needs)).toContain('design')
  })

  it('begins at only checking, never overlaps another, and has an end', () => {
    const { inputs } = inside(inside(workflow.on).workflow_dispatch)
    expect(inside(inputs).what).toMatchObject({ default: 'check only', options: ['check only', 'release'] })
    expect(workflow.concurrency).toEqual({ group: 'release', 'cancel-in-progress': 'false' })
    for (const name of Object.keys(jobs)) {
      if (job(name).uses === undefined) expect(Number(words(job(name)['timeout-minutes']))).toBeLessThanOrEqual(30)
    }
  })
})
