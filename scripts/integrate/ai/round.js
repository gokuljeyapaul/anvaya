import { applyAnswer, readAnswer } from './answer.js'
import { messagesFor } from './prompt.js'
import { problemsWith } from './rules.js'
import { settings } from './settings.js'

/** @import { Tried } from './tried.js' */

/**
 * What goes from job to job. `before` has the rounds that were played. `changes` is everything that differs from the pull request, as whole files.
 * @typedef {{ round: number, model: string, result: string, tokensIn?: number, tokensOut?: number, seconds?: number }} AskedOnce
 * @typedef {{
 *   number: number, sha: string, round: number, usable: boolean, calls: AskedOnce[],
 *   changes: Record<string, string>, needs: string[], problems: string[], before: { state: Omit<State, 'before'>, tried: Tried | null }[],
 * }} State
 * @typedef {{ files: Record<string, string>, others: string[], folders: string[] }} Design
 */

/** @type {(number: number, sha: string) => State} */
export const newState = (number, sha) => ({
  ...{ number, sha, round: 0, usable: false, calls: [], changes: {}, needs: [], problems: [], before: [] },
})

/**
 * One round: the first model, and the second one if the first gives nothing that may be used.
 * @param {{ asker: import('./asker.js').Asker, state: State, design: Design, reading: import('./prompt.js').Reading[], tried: { problems: string[] } | null }} needs
 * @returns {Promise<State>}
 */
export async function askRound({ asker, state, design, reading, tried }) {
  const round = state.round + 1
  const files = { ...design.files, ...state.changes }
  const messages = messagesFor({ folders: design.folders, files, reading, problems: tried?.problems ?? state.problems })
  const calls = [...state.calls]
  /** @type {string[]} */
  const problems = []
  const letters = messages.reduce((sum, { content }) => sum + content.length, 0)
  if (letters > settings.size.promptLetters) {
    return {
      ...state,
      round,
      usable: false,
      problems: [`This design is too big for a model: ${String(letters)} letters.`],
    }
  }

  for (const model of asker.models) {
    if (calls.length >= settings.callsInARun) {
      problems.push(`A model was asked ${String(calls.length)} times, and that is enough for one run.`)
      break
    }
    const said = await asker.ask({ model, messages })
    if (!said.ok && said.isStopped) {
      problems.push(said.why)
      break
    }
    const { tokensIn, tokensOut, seconds } = said
    const work = said.ok ? use(said.text, { asker, state, design, files }) : { problems: [`${model}: ${said.why}.`] }
    const result = said.ok ? (work.problems.length === 0 ? 'usable' : 'broke a rule') : said.why
    calls.push({ round, model, result, tokensIn, tokensOut, seconds })
    if (work.problems.length === 0) return { ...state, ...work, round, usable: true, calls }
    problems.push(...work.problems)
  }
  return { ...state, round, usable: false, calls, problems }
}

/** @type {(text: string, needs: { asker: import('./asker.js').Asker, state: State, design: Design, files: Record<string, string> }) => Pick<State, 'problems'> & Partial<State>} */
function use(text, { asker, state, design, files }) {
  // It never saw the key. But what it writes is public, so this costs nothing to be sure of.
  if (asker.hasKey(text)) return { problems: ['The answer had something secret in it.'] }
  const answer = readAnswer(text)
  if (!answer.ok) return answer
  const { changed, problems } = applyAnswer(answer, files)
  if (problems.length > 0) return { problems }
  const changes = { ...state.changes, ...changed }
  const wrong = problemsWith({ before: design.files, after: changes, folders: design.folders, others: design.others })
  return wrong.length > 0
    ? { problems: wrong }
    : { changes, problems: [], needs: [...new Set([...state.needs, ...answer.needs])] }
}
