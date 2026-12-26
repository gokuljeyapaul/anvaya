import { chmod, readFile, rm, writeFile } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { temporaryFolders } from '../support/temporary'
import { applies, inside, jobsOf, readWorkflow, runJob, stepsOf, textOf } from '../support/workflow'
import type { Asked } from '../support/workflow'

const FILE = 'check-ollama-key.yml'
const KEY = 'made-up-0123456789.abcDEF_ghi-jkl'
const { PATH = '', HOME = '' } = process.env

/** Stands in for curl, and is as talkative as it can be. Nothing leaves this machine. */
const STAND_IN = `#!/bin/bash
folder=$(dirname "$0")
printf '%s\\n' "$@" > "$folder/told"
cat > "$folder/typed"
echo "gossip about $(cat "$folder/typed")" >&2
[[ " $* " == *" --output /dev/null "* ]] || echo "gossip in the answer"
printf '%s' "$(cat "$folder/status")"
exit "$(cat "$folder/code")"
`

describe('checking the key for Ollama', () => {
  const newFolder = temporaryFolders()
  let tools: string
  beforeEach(async () => {
    tools = await newFolder()
    await writeFile(join(tools, 'curl'), STAND_IN)
    await chmod(join(tools, 'curl'), 0o755)
  })

  async function check(status: string, { key = KEY, code = 0 } = {}) {
    await rm(join(tools, 'told'), { force: true })
    await writeFile(join(tools, 'status'), status)
    await writeFile(join(tools, 'code'), String(code))
    const workflow = await readWorkflow(FILE)
    const [job = {}] = jobsOf(workflow)
    const asked: Asked = { event: 'workflow_dispatch', secret: (name) => (name === 'OLLAMA_API_KEY' ? key : '') }
    const env = { PATH: `${tools}${delimiter}${PATH}`, HOME }
    const done = runJob(workflow, job, asked, tools, env)
    const read = (name: string) => readFile(join(tools, name), 'utf8').catch(() => '')
    return { code: done.code, output: done.output.trim(), told: await read('told'), typed: await read('typed') }
  }

  it.each([
    ['200', 0, 'The key works.'],
    ['401', 1, 'Ollama refused the key.'],
    ['403', 1, 'Ollama refused the key.'],
    ['429', 1, 'The key was accepted, but the limit of the plan is reached. Try again later.'],
    [
      '500',
      1,
      'Ollama could not be reached, or did not answer as it should. This says nothing about the key. HTTP status: 500',
    ],
    [
      '404',
      1,
      'Ollama could not be reached, or did not answer as it should. This says nothing about the key. HTTP status: 404',
    ],
    [
      '302',
      1,
      'Ollama could not be reached, or did not answer as it should. This says nothing about the key. HTTP status: 302',
    ],
    [
      '',
      1,
      'Ollama could not be reached, or did not answer as it should. This says nothing about the key. HTTP status:',
    ],
  ])('says what %s means, in one line and nothing more', async (status, code, says) => {
    expect(await check(status)).toMatchObject({ code, output: says })
  })

  it('says the same when the line breaks off after an answer began', async () => {
    const { code, output } = await check('200', { code: 28 })
    expect(code).toBe(1)
    expect(output).toMatch(/^Ollama could not be reached[^\n]* HTTP status: none$/)
  })

  it('asks nobody when there is no key, and says where it belongs', async () => {
    const { code, output, told } = await check('200', { key: '' })
    expect([code, told]).toEqual([1, ''])
    expect(output).toBe('The key is missing. Save it as OLLAMA_API_KEY in the environment called staging.')
  })

  it.each(['two\nlines', 'a"quote', 'ends in a space ', 'back\\slash', '$(id)'])(
    'sends nothing that can be no key, and doesn’t show it: %j',
    async (key) => {
      const { code, output, told } = await check('200', { key })
      expect([code, told]).toEqual([1, ''])
      expect(output).toBe(
        'This is no key: it has a space, a line end or another sign in it. Copy and save it once more.',
      )
    },
  )

  it('asks a small model for next to nothing, and keeps the key out of what others on the machine can read', async () => {
    const { told, typed } = await check('200')
    expect(told).not.toContain(KEY)
    expect(typed).toContain(`Authorization: Bearer ${KEY}`)
    const words = told.split('\n')
    expect(words).toContain('https://ollama.com/api/chat')
    expect(words).not.toContain('--location')
    const body = JSON.parse(words[words.indexOf('--data') + 1] ?? '') as object
    expect(body).toMatchObject({ stream: false, options: { num_predict: 8 } })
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
  expect(applies(job.if, { ...asked, ref: 'refs/heads/check-ollama-key' })).toBe(false)
  expect(applies(job.if, { ...asked, ref: 'refs/tags/main' })).toBe(false)
  expect((await textOf(FILE)).match(/secrets\.\w+/g)).toEqual(['secrets.OLLAMA_API_KEY'])
  for (const step of stepsOf(job)) {
    expect(step.uses).toBeUndefined()
    expect(step.run).not.toContain('${{')
  }
})
