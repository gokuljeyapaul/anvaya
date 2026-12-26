import { Buffer } from 'node:buffer'
import { Said } from '../github.js'
import { settings } from './settings.js'

const MILLION = 1_000_000
/** For the marks that a model puts around what we send. */
const MARKS_TOKENS = 1000
const TITLE = 'Paid at Token Factory'

/** What was paid before, in rupees: by this run, and by all runs today. @typedef {{ run: number, today: number }} Spent */

/** @param {string} model */
function pricesOf(model) {
  const found = Object.entries(settings.tokenFactory.prices).find(([name]) => name === model)?.[1]
  if (!found) throw new Said('This model has no price in the settings')
  return found
}

/** What a call can't cost more than, before it is made. No token is shorter than one byte. @type {(model: string, messages: { content: string }[], tokens: number) => number} */
export function highestCost(model, messages, tokens) {
  const { input, output } = pricesOf(model)
  const bytes = messages.reduce((sum, { content }) => sum + Buffer.byteLength(content), MARKS_TOKENS)
  return (bytes * input + tokens * output) / MILLION
}

/** What a call did cost, or null when it doesn't say so. @param {string} model @param {any} usage @returns {number | null} */
export function realCost(model, usage) {
  const read = usage?.prompt_tokens
  // Thinking is written too. Should it ever be counted apart, it is in the sum.
  const written = Math.max(usage?.completion_tokens, usage?.total_tokens - read)
  const cached = usage?.prompt_tokens_details?.cached_tokens ?? 0
  const isKnown = [read, usage?.completion_tokens, written, cached].every((n) => Number.isSafeInteger(n) && n >= 0)
  if (!isKnown || read === 0 || cached > read) return null
  const prices = pricesOf(model)
  return ((read - cached) * prices.input + cached * prices.cached + written * prices.output) / MILLION
}

/** Never less than it is. @param {number} amount */
export const rupees = (amount) => `₹${(Math.ceil(amount * 100 - 1e-6) / 100).toFixed(2)}`

/**
 * Why a call may not be made, or nothing.
 * @param {number} highest what it can cost
 * @param {Spent} spent
 */
export function tooMuch(highest, { run, today }) {
  const { most } = settings.tokenFactory
  const over = run + highest > most.run ? 'run' : today + highest > most.day ? 'day' : null
  if (over === null) return ''
  const [paid, limit] = over === 'run' ? [run, most.run] : [today, most.day]
  return `No model was asked, because that could cost up to ${rupees(highest)}. With the ${rupees(paid)} paid already, that is more than ₹${String(limit)} for a ${over}.`
}

/**
 * How a job tells GitHub what it paid: the runner takes this line for a notice, and keeps it with that job alone. No
 * other job can take it away again, as it could an artifact.
 * @param {number} amount
 */
export const recordOf = (amount) =>
  `::notice title=${TITLE}::INR ${(Math.ceil(amount * 10_000 - 1e-6) / 10_000).toFixed(4)}`

/** What a job paid, by the notices that GitHub has of it, or null. @param {any[]} notices */
export function recordedIn(notices) {
  const amounts = notices
    .filter((one) => one?.title === TITLE)
    .flatMap(({ message }) => /^INR (\d+(?:\.\d+)?)$/.exec(String(message))?.[1] ?? [])
  return amounts.length > 0 ? Math.max(...amounts.map(Number)) : null
}
