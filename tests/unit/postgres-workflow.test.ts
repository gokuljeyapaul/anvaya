import { readdir } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { LONG_ONES, longestFirst, partsOf, secondsOf } from '../support/parts'
import { inside, listIn, readWorkflow, stepsOf, textOf, words, workflowNames } from '../support/workflow'

const SHARED = 'postgres.yml'

it('the tests with a real Postgres are in one place, for pull requests, for the night and for a release', async () => {
  const names = await workflowNames()
  const texts = await Promise.all(names.map(async (name) => ({ name, text: await textOf(name) })))
  expect(texts.filter(({ text }) => text.includes('test:postgres')).map(({ name }) => name)).toEqual([SHARED])
  for (const name of ['pull-request.yml', 'full-regression.yml'])
    expect(inside(inside((await readWorkflow(name)).jobs).postgres), name).toEqual({
      uses: `./.github/workflows/${SHARED}`,
    })
  // A release waits for all of the full regression.
  expect(inside(inside((await readWorkflow('release.yml')).jobs).regression).uses).toContain('full-regression.yml')
})

it('it runs every part, and only when another workflow asks', async () => {
  const { on, jobs, permissions } = await readWorkflow(SHARED)
  expect([on, permissions]).toEqual([{ workflow_call: '' }, { contents: 'read' }])
  const job = inside(inside(jobs).postgres)
  const parts = listIn(inside(inside(job.strategy).matrix).shard)
  const run = stepsOf(job).find((step) => words(step.run).includes('test:postgres'))
  expect(parts).toEqual(parts.map((_part, i) => String(i + 1)))
  expect(words(run?.run)).toBe(`npm run test:postgres -- --shard=\${{ matrix.shard }}/${String(parts.length)}`)
  expect(words(job.name)).toContain(`of ${String(parts.length)}`)
})

it('a merge still needs every one of them', async () => {
  const { verify } = inside((await readWorkflow('pull-request.yml')).jobs)
  expect(listIn(inside(verify).needs)).toEqual(['tests', 'checks', 'postgres'])
  expect(inside(verify).name).toBe('verify')
})

it('every file is in exactly one part, and the longest are not together', async () => {
  const names = (await readdir(new URL('../postgres', import.meta.url))).filter((name) => name.endsWith('.test.ts'))
  expect(names).toEqual(expect.arrayContaining(LONG_ONES))
  const { jobs } = await readWorkflow(SHARED)
  const count = listIn(inside(inside(inside(inside(jobs).postgres).strategy).matrix).shard).length
  const parts = partsOf(names, count)
  expect(parts.flat().toSorted()).toEqual(names.toSorted())
  const longest = LONG_ONES.slice(0, count)
  for (const part of parts) expect(part.filter((name) => longest.includes(name))).toHaveLength(1)
})

/** A part may take ten minutes in all, and these grow with the app. GitHub's machines run three files at once. */
it('no part takes more than seven minutes', async () => {
  const names = (await readdir(new URL('../postgres', import.meta.url))).filter((name) => name.endsWith('.test.ts'))
  const { jobs } = await readWorkflow(SHARED)
  const count = listIn(inside(inside(inside(inside(jobs).postgres).strategy).matrix).shard).length
  for (const part of partsOf(names, count)) {
    const ends = [0, 0, 0]
    for (const name of longestFirst(part)) ends[ends.indexOf(Math.min(...ends))] = Math.min(...ends) + secondsOf(name)
    expect(Math.max(...ends), part.join(', ')).toBeLessThan(420)
  }
})
