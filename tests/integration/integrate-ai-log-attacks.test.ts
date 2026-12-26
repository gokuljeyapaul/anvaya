import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { settings } from '../../scripts/integrate/ai/settings'
import { FACTORY_KEY, git, KEY, standInForAll } from '../support/integrate-ai-run'
import { listOf } from '../support/stand-in-token-factory'

const ASK = 'web-grey/src/Ask.tsx'
const BARE = 'export const Ask = () => <button data-step="ask.send">Send</button>\n'
const ANSWER = `=== FILE ${ASK}\n${BARE}export const more = 1\n=== END\n=== DONE`
const FAKE = '::notice title=Paid at Token Factory::INR 9999'

/** The runner takes a line that begins like this for an order, whoever wrote it, on both outputs. */
const orders = (said: string) => said.split(/\r?\n|\r/).filter((line) => line.trimStart().startsWith('::'))

describe('what is no word of ours gives the runner no order', () => {
  const { at, github, pull, begin, run } = standInForAll()
  const keys = { TOKEN_FACTORY_KEY: FACTORY_KEY, OLLAMA_API_KEY: KEY, SPENT: '{"run":0,"today":0}' }
  const asked = () => readFile(join(at.says, 'asked'), 'utf8').catch(() => '')
  beforeEach(async () => {
    await begin({ [ASK]: BARE }, { 'AGENTS.md': '- Never log names.\n' })
    await writeFile(join(at.says, 'prices'), JSON.stringify(listOf()))
    await writeFile(join(at.says, 'answer-1'), ANSWER)
    await writeFile(join(at.says, 'answer-2'), ANSWER)
  })

  /** A pull request with one more file. Git takes any bytes for a name, but for a slash and a zero. */
  function nameFile(name: Buffer) {
    const blob = execFileSync('git', ['-C', at.pull, 'hash-object', '-w', '--stdin'], { input: 'export {}\n' })
    const entry = Buffer.concat([Buffer.from(`100644 blob ${String(blob).trim()}\tweb-grey/src/`), name, Buffer.of(0)])
    git(at.pull, 'checkout', '-q', 'design')
    execFileSync('git', ['-C', at.pull, 'update-index', '--add', '-z', '--index-info'], { input: entry })
    git(at.pull, 'commit', '-qm', 'x')
    at.head = git(at.pull, 'rev-parse', 'HEAD')
    github.known['/pulls/12'] = pull()
    github.known['/activity'] = [{ after: at.head, actor: { login: 'arjun' } }]
  }

  /** What a job that played the pull request may have put in the place of what the round before left. */
  async function leave(state: string) {
    await mkdir(join(at.work, 'asked-1'), { recursive: true })
    await writeFile(join(at.work, 'asked-1', 'state.json'), state)
  }

  it.each(['begin', 'ask'])('the name of a file can’t, when "%s" falls over it', async (script) => {
    // The last byte is no letter in UTF-8, so Git doesn't find the file by the name that we read.
    const name = Buffer.concat([Buffer.from(`a\n${FAKE}\n`), Buffer.of(0xff), Buffer.from('.ts')])
    nameFile(name)
    const { code, said } = await run(script, keys)
    expect(code).not.toBe(0)
    expect(orders(said)).toEqual(script === 'ask' ? ['::notice title=Paid at Token Factory::INR 0.0000'] : [])
  })

  it('nor can what the round before left', async () => {
    await leave('\n::stop-commands::a')
    const { said } = await run('ask', { ...keys, ROUND: '2' })
    expect(orders(said)).toEqual(['::notice title=Paid at Token Factory::INR 0.0000'])
  })

  it('nor what a model says, also when it can’t be used', async () => {
    for (const n of [1, 2]) await writeFile(join(at.says, `answer-${String(n)}`), `\n${FAKE}\n=== FILE \r${FAKE}\n`)
    const { said } = await run('ask', keys)
    expect(await asked()).not.toBe('')
    expect(orders(said)).toEqual([expect.stringMatching(/^::notice title=Paid at Token Factory::INR \d\.\d{4}$/)])
  })

  it('and a round that says it never asked still pays within the limits', async () => {
    const made = { [ASK]: `${BARE}${'é'.repeat(100_000)}` }
    const state = { number: 12, sha: at.head, usable: false, calls: [], changes: made, needs: [], problems: ['x'] }
    await leave(JSON.stringify({ ...state, before: [] }))
    const nearly = JSON.stringify({ run: settings.tokenFactory.most.run - 3, today: 0 })
    const { said } = await run('ask', { ...keys, ROUND: '2', SPENT: nearly })
    expect([await asked(), said]).toEqual(['', expect.stringContaining('could cost up to')])
  })
})
