import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { settings } from '../../scripts/integrate/ai/settings'
import { STEP } from '../../scripts/integrate/ai/turns'
import { FACTORY_KEY, KEY, standInForAll } from '../support/integrate-ai-run'
import { listOf } from '../support/stand-in-token-factory'

const ASK = 'web-grey/src/Ask.tsx'
const BARE = 'export const Ask = () => <button data-step="ask.send">Send</button>\n'
const ANSWER = `=== FILE ${ASK}\n${BARE}export const more = 1\n=== END\n=== DONE`
const { most } = settings.tokenFactory
const NOTHING = '{"run":0,"today":0}'

describe('what a run pays', () => {
  const { at, github, begin, run, written } = standInForAll()
  beforeEach(async () => {
    await begin({ [ASK]: BARE, 'api/src/a.ts': 'export const added = 1\n' }, { 'AGENTS.md': '- Never log names.\n' })
    await writeFile(join(at.says, 'prices'), JSON.stringify(listOf()))
    await writeFile(join(at.says, 'answer-1'), ANSWER)
  })
  const today = new Date().toISOString()
  /** A job that asked, and what GitHub wrote down about it: null when it left nothing. */
  const job = (id: number, name: string, paid: number | null, began = today) => {
    const title = 'Paid at Token Factory'
    const message = `INR ${String(paid)}`
    github.known[`/check-runs/${String(id)}/annotations`] = paid === null ? [] : [{ title, message }]
    return { id, name, steps: [{ name: STEP, conclusion: 'success', started_at: began }] }
  }
  const runs = (all: Record<string, object[]>) => {
    const listed = Object.keys(all).map((id) => ({ id: Number(id), conclusion: 'success', updated_at: today }))
    github.known['/actions/workflows/integrate-with-ai.yml/runs'] = { workflow_runs: listed }
    for (const [id, jobs] of Object.entries(all)) github.known[`/actions/runs/${id}/jobs`] = { jobs }
  }
  const spent = async () => {
    const { outputs, said } = await run('still')
    expect(outputs, said).toMatch(/^go=yes$/m)
    return JSON.parse(/^spent=(.*)$/m.exec(outputs)?.[1] ?? '') as unknown
  }
  const asks = (more: Record<string, string> = {}) =>
    run('ask', { TOKEN_FACTORY_KEY: FACTORY_KEY, OLLAMA_API_KEY: KEY, SPENT: NOTHING, ...more })
  const sent = () => readFile(join(at.says, 'asked'), 'utf8').catch(() => '')

  it('is added up from what GitHub wrote down, for this run and for the day', async () => {
    const long = '2020-01-01T00:00:00Z'
    runs({ 77: [job(1, 'ask 1', 1.5), job(2, 'ask 2', 0.25)], 60: [job(3, 'ask 1', 2), job(4, 'ask 2', 5, long)] })
    expect(await spent()).toEqual({ run: 1.75, today: 3.75 })
  })

  it('has every run in it that goes on over midnight, whenever GitHub last changed its entry', async () => {
    const jobs = [job(3, 'ask 1', 2)]
    runs({ 60: jobs })
    const listed = { id: 60, conclusion: null, updated_at: '2020-01-01T00:00:00Z' }
    github.known['/actions/workflows/integrate-with-ai.yml/runs'] = { workflow_runs: [listed] }
    expect(await spent()).toEqual({ run: 0, today: 2 })
    github.known['/actions/runs/60/jobs'] = {
      jobs: Array(settings.turnsInADay)
        .fill(jobs)
        .flat()
        .map((one: object, i) => ({ ...one, name: `ask ${String(i)}` })),
    }
    expect((await run('still')).outputs).toBe('go=no\n')
  })

  it('has this run in it before GitHub lists it', async () => {
    runs({})
    github.known['/actions/runs/77/jobs'] = { jobs: [job(1, 'ask 1', 1.5)] }
    expect(await spent()).toEqual({ run: 1.5, today: 1.5 })
  })

  it('counts a job that left nothing as all that a run may cost, and a job listed twice once', async () => {
    runs({ 77: [job(1, 'ask 1', 1.5), job(2, 'ask 1', null)], 60: [job(3, 'ask 1', null)] })
    expect(await spent()).toEqual({ run: 1.5, today: 1.5 + most.run })
  })

  it('looks again when a job has only just ended, because GitHub may be a moment late', async () => {
    const late = job(1, 'ask 1', 1.5)
    const { ['/check-runs/1/annotations']: notices } = github.known
    runs({ 77: [{ ...late, steps: late.steps.map((step) => ({ ...step, completed_at: new Date().toISOString() })) }] })
    let looks = 0
    github.before = (path) => {
      if (path !== '/check-runs/1/annotations') return
      looks += 1
      github.known[path] = looks === 1 ? [] : notices
    }
    expect(await spent()).toEqual({ run: 1.5, today: 1.5 })
  })

  it('says that nobody could count, and then only Ollama may be asked', async () => {
    runs({ 77: [{ ...job(1, 'ask 1', 1) }] })
    github.known['/check-runs/1/annotations'] = undefined
    expect(await spent()).toBeNull()
    const { said } = await asks({ SPENT: 'null' })
    expect([await sent(), said]).toEqual(['', expect.stringContaining('nobody could count')])
    expect((await asks({ SPENT: 'null', TOKEN_FACTORY_KEY: '' })).outputs).toBe('asked=yes\nusable=yes\n')
  })

  it('is told to GitHub by the job that asked', async () => {
    const { said, outputs } = await asks()
    expect(outputs, said).toBe('asked=yes\nusable=yes\n')
    expect(said).toMatch(/^::notice title=Paid at Token Factory::INR 1\.4650$/m)
    const asked = await sent()
    expect(asked).toContain('https://api.sarvam.ai/v2/chat/completions')
    expect(asked).not.toContain(KEY)
  })

  it('is told by the job for the remarks too, which asks nobody over the limit', async () => {
    const keys = { TOKEN_FACTORY_KEY: FACTORY_KEY, OLLAMA_API_KEY: KEY }
    const over = await run('remark', { ...keys, SPENT: JSON.stringify({ run: most.run, today: most.run }) })
    expect([await sent(), over.said]).toEqual(['', expect.stringMatching(/could cost up to[^]*INR 0\.0000/)])
    await writeFile(join(at.says, 'answer-1'), '=== DONE')
    const { said, outputs } = await run('remark', { ...keys, SPENT: NOTHING })
    expect(outputs, said).toBe('remarks=yes\n')
    expect(said).toMatch(/^::notice title=Paid at Token Factory::INR 1\.4650$/m)
  })

  it('is told to GitHub even when the job falls over', async () => {
    const { code, said } = await asks({ ROUND: '2' })
    expect(code).not.toBe(0)
    expect(said).toMatch(/^::notice title=Paid at Token Factory::INR 0\.0000$/m)
  })

  it('goes on with Ollama without the key, and says so', async () => {
    const { said } = await asks({ TOKEN_FACTORY_KEY: '' })
    expect(said).toContain('No key for Token Factory is saved, so Ollama is asked.')
    expect(await sent()).toMatch(/^https:\/\/ollama\.com/)
  })

  it('is one line in the comment, from GitHub and not from what the jobs handed on', async () => {
    await asks()
    runs({ 77: [job(1, 'ask 1', 1.465), job(2, 'remarks', 0.5)], 60: [job(3, 'ask 1', 7)] })
    expect((await run('publish')).code).toBe(0)
    const lines = (JSON.parse(written().at(-1)?.body ?? '{}') as { body: string }).body.split('\n')
    expect(lines.filter((line) => line.includes('₹'))).toEqual([
      'This run cost about ₹1.97 at Token Factory, by list price before tax.',
    ])
  })

  it.each<[string, number | null, RegExp]>([
    ['no line for a run that cost nothing', 0, /^[^₹]+$/],
    ['"at most" for a run that nobody could count to the end', null, /cost at most ₹10\.00/],
  ])('has %s', async (_what, paid, line) => {
    await asks()
    runs({ 77: [job(1, 'ask 1', paid)] })
    expect((await run('publish')).code).toBe(0)
    expect(written().at(-1)?.body).toMatch(line)
  })

  it('comes without the line when GitHub doesn’t say what was paid', async () => {
    await asks()
    runs({ 77: [job(1, 'ask 1', 1)] })
    github.known['/check-runs/1/annotations'] = undefined
    expect((await run('publish')).code).toBe(0)
    expect(written().at(-1)?.body).not.toContain('₹')
  })
})
