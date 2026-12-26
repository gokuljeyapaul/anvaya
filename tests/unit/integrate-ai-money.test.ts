import { describe, expect, it } from 'vitest'
import { chooseAsker } from '../../scripts/integrate/ai/asker'
import { highestCost, realCost, recordedIn, recordOf } from '../../scripts/integrate/ai/money'
import { askRound, newState } from '../../scripts/integrate/ai/round'
import { settings } from '../../scripts/integrate/ai/settings'
import { standInOllama } from '../support/stand-in-ollama'
import { factoryStream, listOf, standInTokenFactory, USAGE } from '../support/stand-in-token-factory'

const [KEY, OTHER] = ['a-made-up-factory-key', 'a-made-up-ollama-key']
const { model, second, most, answerTokens, address } = settings.tokenFactory
const ASK = 'web-grey/src/Ask.tsx'
const BARE = 'export const Ask = () => <button data-step="ask.send">Send</button>\n'
const GOOD = `=== FILE ${ASK}\n// connected\n${BARE}=== END\n=== DONE`
const MESSAGES = [{ role: 'user', content: 'Connect it.' }]
/** What one call with USAGE costs with the first model: 30,000 at INR 14 and 19,000 at INR 55 for a million. */
const ONE = 1.465

const NOTHING = { run: 0, today: 0 }
type Spent = typeof NOTHING | null
function asker(send: typeof fetch, spent: Spent = NOTHING, keys: object = { tokenFactory: KEY, ollama: OTHER }) {
  const chosen = chooseAsker({ keys, send, spent })
  if (!chosen) throw new Error('Nobody to ask')
  return chosen
}
const round = (one: ReturnType<typeof asker>, more: object = {}) =>
  askRound({
    ...{ asker: one, state: newState(70, 'a'.repeat(40)), reading: [], tried: null },
    ...{ design: { files: { [ASK]: BARE }, others: [], folders: ['web-grey/src/'] }, ...more },
  })

describe('who is asked', () => {
  it('is Token Factory with its key, in its own words, and nobody else', async () => {
    const factory = standInTokenFactory([GOOD])
    const state = await round(asker(factory.send))
    expect(state).toMatchObject({ usable: true, changes: { [ASK]: `// connected\n${BARE}` } })
    expect(state.calls).toMatchObject([{ model, result: 'usable', tokensIn: 30_000, tokensOut: 19_000 }])
    const [{ url, init, body } = { url: '', init: undefined, body: {} }] = factory.asked
    expect(url).toBe('https://api.sarvam.ai/v2/chat/completions')
    expect(init).toMatchObject({ redirect: 'error', headers: { 'api-subscription-key': KEY } })
    expect(JSON.stringify(init?.headers)).not.toContain(OTHER)
    expect(body).toMatchObject({ model, max_tokens: answerTokens, reasoning_effort: 'low' })
    expect(body).toMatchObject({ stream: true, stream_options: { include_usage: true } })
    expect(JSON.stringify(body)).not.toMatch(/a-made-up/)
  })

  it('is Ollama without that key, and says so, and costs nothing', async () => {
    const ollama = standInOllama(GOOD)
    // Nobody could count what was paid, which doesn't matter here.
    const one = asker(ollama.send, null, { tokenFactory: '', ollama: OTHER })
    expect(one.note).toBe('No key for Token Factory is saved, so Ollama is asked.')
    expect((await round(one)).calls).toMatchObject([{ model: settings.ollama.model }])
    expect(ollama.asked).toMatchObject([{ url: 'https://ollama.com/api/chat' }])
    expect(one.paid()).toBe(0)
  })

  it('is Ollama when the settings say so, whatever keys there are', () => {
    const { send } = standInOllama()
    const one = chooseAsker({ keys: { tokenFactory: KEY, ollama: OTHER }, send, spent: NOTHING, provider: 'ollama' })
    expect([one?.models, one?.note]).toEqual([[settings.ollama.model, settings.ollama.second], ''])
  })

  it('is nobody without a key for either', () => {
    const { send } = standInOllama()
    expect(chooseAsker({ keys: { tokenFactory: ' ', ollama: '' }, send, spent: NOTHING })).toBeNull()
    expect(chooseAsker({ keys: { tokenFactory: KEY, ollama: '' }, send, spent: null, provider: 'ollama' })).toBeNull()
  })

  it('never keeps an answer that has either key in it', async () => {
    for (const key of [KEY, OTHER]) {
      const evil = GOOD.replace('// connected', `// ${key}`)
      const state = await round(asker(standInTokenFactory([evil, evil]).send))
      expect(state).toMatchObject({ usable: false, changes: {} })
      expect(JSON.stringify(state)).not.toContain(key)
    }
  })
})

describe('what it costs', () => {
  it('is known before, and can’t be more: no token is shorter than a byte', () => {
    const words = [{ role: 'user', content: 'அ'.repeat(1_000_000) }]
    expect(highestCost(model, words, 0)).toBeGreaterThanOrEqual(3 * 14)
    expect(highestCost(model, words, 0)).toBeLessThan(3 * 14 + 0.1)
    expect(highestCost(second, [], 1_000_000)).toBeCloseTo(45, 1)
    expect(() => highestCost('another-model', [], 1)).toThrow('no price')
  })

  it('is what was used, by the price of that model, with the thinking and what was cached', () => {
    expect(realCost(model, USAGE)).toBeCloseTo(ONE)
    const cached = { ...USAGE, prompt_tokens_details: { cached_tokens: 20_000 } }
    expect(realCost(model, cached)).toBeCloseTo((10_000 * 14 + 20_000 * 0.25 + 19_000 * 55) / 1e6)
    // Whatever isn't counted as read was written.
    expect(realCost(second, { ...USAGE, total_tokens: 60_000 })).toBeCloseTo((30_000 * 13.5 + 30_000 * 45) / 1e6)
  })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['no numbers', { prompt_tokens: 'many', completion_tokens: 1, total_tokens: 1 }],
    ['less than nothing', { ...USAGE, completion_tokens: -1 }],
    ['nothing read', { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }],
    ['more cached than read', { ...USAGE, prompt_tokens_details: { cached_tokens: 30_001 } }],
  ])('is not known from %s', (_what, usage) => {
    expect(realCost(model, usage)).toBeNull()
  })

  const highest = highestCost(model, MESSAGES, answerTokens)
  it.each<[string, () => Response | Error, number]>([
    ['it was answered', () => factoryStream('Yes.'), ONE],
    ['it was cut off', () => factoryStream('Yes', { reason: 'length' }), ONE],
    ['it doesn’t say what it used', () => factoryStream('Yes.', { usage: null }), highest],
    ['the line broke', () => new Error('No line'), highest],
    ['the answer broke off', () => factoryStream('Yes', { usage: null, isWhole: false }), highest],
    ['it reported trouble', () => new Response('data: {"error":{"message":"x"}}\n\n'), highest],
    ['it fell over', () => new Response('', { status: 502 }), highest],
    ['it refused the key', () => new Response('', { status: 403 }), 0],
    ['there is no credit', () => new Response('', { status: 402 }), 0],
    ['it is busy', () => new Response('', { status: 429 }), 0],
  ])('is counted when %s', async (_what, answer, cost) => {
    const one = asker(standInTokenFactory([answer()]).send)
    await one.ask({ model, messages: MESSAGES })
    expect(one.paid()).toBeCloseTo(cost)
  })

  it('has the answer when all of it came, and our own words for what went wrong', async () => {
    const says = async (answer: Response) =>
      asker(standInTokenFactory([answer]).send).ask({ model, messages: MESSAGES })
    expect(await says(factoryStream('Yes.'))).toMatchObject({ ok: true, text: 'Yes.' })
    expect(await says(factoryStream('Yes', { isWhole: false }))).toMatchObject({
      ok: false,
      why: 'its answer broke off',
    })
    expect(await says(factoryStream('Y', { reason: 'length' }))).toMatchObject({ ok: false, why: /no room left/ })
    const empty = new Response(`No credits for ${KEY}`, { status: 402 })
    expect(await says(empty)).toMatchObject({ ok: false, why: 'it answered 402: there is no credit left' })
  })

  it('goes from job to job as one line that only we write', () => {
    expect(recordOf(1.23451)).toBe('::notice title=Paid at Token Factory::INR 1.2346')
    const record = (message: string, title = 'Paid at Token Factory') => ({
      annotation_level: 'notice',
      title,
      message,
    })
    const other = record('Node is old', '')
    expect(recordedIn([other, record('INR 1.2346')])).toBe(1.2346)
    // Nobody can make it less by adding one.
    expect(recordedIn([record('INR 1.2346'), record('INR 0.0000')])).toBe(1.2346)
    for (const none of [[], [other], [record('INR -5')], [record('free')], [null]]) expect(recordedIn(none)).toBeNull()
  })
})

describe('a limit', () => {
  it.each<[string, typeof NOTHING]>([
    ['run', { run: most.run - 1, today: 0 }],
    ['day', { run: 0, today: most.day - 1 }],
  ])('of a %s is never passed, and the comment can say why', async (word, spent) => {
    const { asked, send } = standInTokenFactory([GOOD])
    const state = await round(asker(send, spent))
    expect(asked).toHaveLength(0)
    expect(state).toMatchObject({ usable: false, calls: [], round: 1 })
    expect(state.problems).toHaveLength(1)
    expect(state.problems.join()).toMatch(new RegExp(`could cost up to ₹.*more than ₹\\d+ for a ${word}`))
  })

  it('counts the first call before the second model is asked', async () => {
    const high = highestCost(second, MESSAGES, answerTokens)
    const { asked, send } = standInTokenFactory(['nonsense', GOOD])
    // There is room for the second alone, and not after what the first cost.
    const state = await round(asker(send, { run: 0, today: most.day - high - 1 }))
    expect(asked.map(({ body }) => body.model)).toEqual([model])
    expect(state.problems.join()).toMatch(/for a day/)
  })

  it('leaves room for three rounds as long as those that were measured', () => {
    const measured = { prompt_tokens: 33_424, completion_tokens: 27_263, total_tokens: 60_687 }
    const letters = [{ role: 'user', content: 'x'.repeat(4 * 33_424) }]
    const spent = 2 * (realCost(model, measured) ?? 0)
    expect(spent + highestCost(model, letters, answerTokens)).toBeLessThan(most.run)
  })

  it.each<[string, unknown]>([
    ['nobody could count what was paid', null],
    ['it is no number', { run: 'x', today: 0 }],
    ['it is less than nothing', { run: 0, today: -1 }],
  ])('stops everything when %s', async (_what, spent) => {
    const { asked, send } = standInTokenFactory([GOOD])
    expect((await round(asker(send, spent as Spent))).problems.join()).toMatch(/nobody could count/)
    expect(asked).toHaveLength(0)
  })
})

describe('the prices', () => {
  it('are looked up once, without the key, before anything is paid', async () => {
    const { looked, asked, send } = standInTokenFactory(['nonsense', GOOD])
    await round(asker(send))
    expect([looked.length, asked.length]).toEqual([1, 2])
    expect(JSON.stringify(looked)).not.toContain(KEY)
  })

  it('may have become lower', async () => {
    const { send } = standInTokenFactory([GOOD], listOf({ [model]: { output: 1 } }))
    expect(await round(asker(send))).toMatchObject({ usable: true })
  })

  it.each<[string, object | Error]>([
    ['higher', listOf({ [model]: { output: 56 } })],
    ['higher for what is cached', listOf({ [second]: { cached_input: 3 } })],
    ['in other money', listOf({ [model]: { currency: 'USD' } })],
    ['for something else', listOf({ [model]: { unit: 'per_1k_tokens' } })],
    ['no numbers', listOf({ [model]: { input: null } })],
    ['gone', { data: [] }],
    ['not to be read', new Error('No line')],
  ])('stop everything when they are %s', async (_what, prices) => {
    const { asked, send } = standInTokenFactory([GOOD], prices)
    const state = await round(asker(send))
    expect(asked).toHaveLength(0)
    expect(state.problems.join()).toMatch(/prices .*settings\.js/)
  })

  it('belong to every model that is asked, with the day they were read', () => {
    expect(Object.keys(settings.tokenFactory.prices)).toEqual([model, second])
    expect(settings.tokenFactory.pricesRead).toMatch(/^\d{4}-\d\d-\d\d$/)
    expect(address).toMatch(/^https:/)
  })
})
