import { highestCost, tooMuch } from './money.js'
import { askOllama } from './ollama.js'
import { settings } from './settings.js'
import { askTokenFactory, pricesStand } from './token-factory.js'

/**
 * Whoever is asked. `paid` is in rupees, and only what was paid through this one.
 * @typedef {import('./ollama.js').Said & { isStopped?: boolean }} Said `isStopped` when no model was asked, and none may be
 * @typedef {{
 *   models: string[], note: string, paid: () => number, hasKey: (text: string) => boolean,
 *   ask: (question: { model: string, messages: { role: string, content: string }[], tokens?: number }) => Promise<Said>,
 * }} Asker
 */

/**
 * Token Factory when the settings and a key allow it, and otherwise Ollama.
 * @param {{ keys: { tokenFactory?: string, ollama?: string }, send: typeof fetch, spent: import('./money.js').Spent | null, provider?: string }} all
 *   `spent` is null when nobody could count it
 * @returns {Asker | null} null when there is no key
 */
export function chooseAsker({ keys, send, spent, provider = settings.provider }) {
  const [factoryKey, ollamaKey] = [keys.tokenFactory?.trim() ?? '', keys.ollama?.trim() ?? '']
  const hasKey = (/** @type {string} */ text) => [factoryKey, ollamaKey].some((key) => key !== '' && text.includes(key))
  if (provider === 'tokenFactory' && factoryKey !== '') return { ...factory(factoryKey, send, spent), hasKey, note: '' }
  if (ollamaKey === '') return null
  const { model: first, second, answerTokens } = settings.ollama
  return {
    ...{ models: [first, second], hasKey, paid: () => 0 },
    note: provider === 'tokenFactory' ? 'No key for Token Factory is saved, so Ollama is asked.' : '',
    ask: ({ model, messages, tokens = answerTokens }) => askOllama({ key: ollamaKey, model, messages, send, tokens }),
  }
}

/** @type {(key: string, send: typeof fetch, spent: import('./money.js').Spent | null) => Pick<Asker, 'models' | 'paid' | 'ask'>} */
function factory(key, send, spent) {
  const { model: first, second, answerTokens } = settings.tokenFactory
  let paid = 0
  /** @type {Promise<boolean> | null} */
  let looked = null

  /** Why nobody may be asked, or nothing. @param {number} highest */
  async function whyNot(highest) {
    if (!isCounted(spent)) return 'No model was asked, because nobody could count what was paid today.'
    const why = tooMuch(highest, { run: spent.run + paid, today: spent.today + paid })
    if (why !== '') return why
    looked ??= pricesStand(send)
    return (await looked)
      ? ''
      : 'No model was asked, because the prices at Token Factory can’t be read, or are higher than in scripts/integrate/ai/settings.js.'
  }

  return {
    ...{ models: [first, second], paid: () => paid },
    async ask({ model, messages, tokens = answerTokens }) {
      const why = await whyNot(highestCost(model, messages, tokens))
      if (why !== '') return { ok: false, why, isStopped: true, tokensIn: 0, tokensOut: 0, seconds: 0 }
      const { cost, ...said } = await askTokenFactory({ key, model, messages, send, tokens })
      paid += cost
      return said
    },
  }
}

/** @type {(spent: import('./money.js').Spent | null) => spent is import('./money.js').Spent} */
const isCounted = (spent) => [spent?.run, spent?.today].every((n) => typeof n === 'number' && n >= 0)
