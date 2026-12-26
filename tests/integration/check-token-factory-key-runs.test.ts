import { chmod, readFile, rm, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { settings } from '../../scripts/integrate/ai/settings'
import { temporaryFolders } from '../support/temporary'
import { applies, inside, jobsOf, readWorkflow, runJob, stepsOf, textOf } from '../support/workflow'
import type { Asked } from '../support/workflow'

const FILE = 'check-token-factory-key.yml'
const KEY = 'made-up_0123456789.abcDEF-ghi'
const { PATH = '', HOME = '' } = process.env

/** Stands in for curl, and is as talkative as it can be. It says one thing with a key, and another without. */
const STAND_IN = `#!/bin/bash
folder=$(dirname "$0")
typed=$(cat)
printf '%s\\n' "$@" "--- with \${#typed}" >> "$folder/told"
printf '%s' "$typed" >> "$folder/typed"
echo "gossip about $typed" >&2
[[ " $* " == *" --output /dev/null "* ]] || echo "gossip in the answer"
[ -n "$typed" ] && cat "$folder/with" || cat "$folder/without"
exit "$(cat "$folder/code")"
`
const UNCLEAR =
  'Token Factory could not be reached, or did not answer as it should. This says nothing about the key. HTTP status: '

describe('checking the key for Token Factory', () => {
  const newFolder = temporaryFolders()
  let tools: string
  beforeEach(async () => {
    tools = await newFolder()
    await writeFile(join(tools, 'curl'), STAND_IN)
    await chmod(join(tools, 'curl'), 0o755)
  })

  async function check(status: string, { key = KEY, code = 0, without = '403' } = {}) {
    for (const name of ['told', 'typed']) await rm(join(tools, name), { force: true })
    await writeFile(join(tools, 'with'), status)
    await writeFile(join(tools, 'without'), without)
    await writeFile(join(tools, 'code'), String(code))
    const workflow = await readWorkflow(FILE)
    const [job = {}] = jobsOf(workflow)
    const asked: Asked = { event: 'workflow_dispatch', secret: (name) => (name === 'TOKEN_FACTORY_KEY' ? key : '') }
    const done = runJob(workflow, job, asked, tools, { PATH: `${tools}${delimiter}${PATH}`, HOME })
    const read = (name: string) => readFile(join(tools, name), 'utf8').catch(() => '')
    return { code: done.code, output: done.output.trim(), told: await read('told'), typed: await read('typed') }
  }

  it.each([
    ['404', 0, 'The key works.'],
    ['400', 0, 'The key works.'],
    ['422', 0, 'The key works.'],
    ['401', 1, 'Token Factory refused the key.'],
    ['403', 1, 'Token Factory refused the key.'],
    ['402', 1, 'The key was accepted, but there is no credit left.'],
    ['429', 1, 'Token Factory is busy. Try again later.'],
    ['200', 1, `${UNCLEAR}200`],
    ['500', 1, `${UNCLEAR}500`],
    ['', 1, UNCLEAR.trim()],
  ])('says what %s means, in one line and nothing more', async (status, code, says) => {
    expect(await check(status)).toMatchObject({ code, output: says })
  })

  it('believes nothing when a request without a key gets as far', async () => {
    const { code, output, typed } = await check('404', { without: '404' })
    expect([code, typed]).toEqual([1, ''])
    expect(output).toBe(
      'This can’t be told for nothing any more: Token Factory answers 404 without a key too. This says nothing about the key.',
    )
  })

  it('says the same when the line breaks off', async () => {
    const { code, output } = await check('404', { code: 28 })
    expect([code, output]).toEqual([1, expect.stringMatching(/^[^\n]* This says nothing about the key\.[^\n]*$/)])
  })

  it('asks nobody when there is no key, and says where it belongs', async () => {
    const { code, output, told } = await check('404', { key: '' })
    expect([code, told]).toEqual([1, ''])
    expect(output).toBe('The key is missing. Save it as TOKEN_FACTORY_KEY in the environment called staging.')
  })

  it.each(['two\nlines', 'a"quote', 'ends in a space ', 'back\\slash', '$(id)'])(
    'sends nothing that can be no key, and doesn’t show it: %j',
    async (key) => {
      const { code, output, told } = await check('404', { key })
      expect([code, told]).toEqual([1, ''])
      expect(output).toMatch(/^This is no key: [^\n]*$/)
    },
  )

  it('asks for a model that there isn’t, so nothing is paid, and keeps the key out of what others can read', async () => {
    const { told, typed } = await check('404')
    expect(told).not.toContain(KEY)
    expect(typed).toBe(`header = "api-subscription-key: ${KEY}"`)
    const words = told.split('\n')
    expect(words.filter((word) => word.startsWith('http'))).toEqual(Array(2).fill(settings.tokenFactory.address))
    expect(words).not.toContain('--location')
    const body = JSON.parse(words[words.indexOf('--data') + 1] ?? '') as object
    expect(body).toMatchObject({ model: 'no-such-model', max_tokens: 1 })
  })
})

it('is run by hand, on main, with no other right than the key', async () => {
  const workflow = await readWorkflow(FILE)
  expect(Object.keys(inside(workflow.on))).toEqual(['workflow_dispatch'])
  expect(await textOf(FILE)).toMatch(/^permissions: \{\}$/m)
  const jobs = jobsOf(workflow)
  expect(jobs).toHaveLength(1)
  const [job = {}] = jobs
  expect(job).toMatchObject({ environment: 'staging', 'timeout-minutes': '2' })
  expect(job.permissions).toBeUndefined()
  const asked: Asked = { event: 'workflow_dispatch', secret: () => KEY }
  expect(applies(job.if, asked)).toBe(true)
  expect(applies(job.if, { ...asked, ref: 'refs/heads/check-token-factory-key' })).toBe(false)
  expect(applies(job.if, { ...asked, ref: 'refs/tags/main' })).toBe(false)
  expect((await textOf(FILE)).match(/secrets\.\w+/g)).toEqual(['secrets.TOKEN_FACTORY_KEY'])
  for (const step of stepsOf(job)) {
    expect(step.uses).toBeUndefined()
    expect(step.run).not.toContain('${{')
  }
})
