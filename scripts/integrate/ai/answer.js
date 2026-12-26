/** @typedef {{ path: string, content: string }} NewFile */
/** @typedef {{ path: string, parts: { old: string, now: string }[] }} Edit */
/** @typedef {{ ok: true, files: NewFile[], edits: Edit[], needs: string[] }} Answer */

const DONE = '=== DONE'
const ORDER = /^=== ([A-Z]+)(?: (.*))?$/
const PART = /<<<<<<< SEARCH\n([^]*?)\n?=======\n([^]*?)\n?>>>>>>> REPLACE\n/g

/**
 * Reads the only format we take. What stands outside of it is talk, and does nothing.
 * @param {string} text
 * @returns {Answer | { ok: false, problems: string[] }}
 */
export function readAnswer(text) {
  const lines = text.replaceAll('\r\n', '\n').split('\n')
  /** @type {Answer} */
  const answer = { ok: true, files: [], edits: [], needs: [] }
  /** @type {string[]} */
  const problems = []
  let isDone = false

  for (let at = 0; at < lines.length && !isDone; at += 1) {
    const [, order, what = ''] = ORDER.exec(lines[at]?.trimEnd() ?? '') ?? []
    if (order === undefined) continue
    if (order === 'DONE') isDone = true
    else if (order === 'NEEDS') answer.needs.push(...needIn(what, lines.slice(at + 1)))
    else if (order === 'FILE' || order === 'CHANGE') {
      const end = lines.findIndex((line, i) => i > at && ORDER.test(line.trimEnd()))
      if (end < 0 || lines[end]?.trimEnd() !== '=== END') {
        problems.push(`"=== ${order} ${what}" has no "=== END" of its own.`)
        break
      }
      take(answer, problems, order, what.trim(), lines.slice(at + 1, end))
      at = end
    } else problems.push(`There is no "=== ${order}". Use only FILE, CHANGE, NEEDS, END and DONE.`)
  }

  if (!isDone && problems.length === 0)
    problems.push(`The answer doesn't end with "${DONE}", so a part may be missing.`)
  const paths = [...answer.files, ...answer.edits].map(({ path }) => path)
  for (const path of new Set(paths.filter((one, i) => paths.indexOf(one) !== i)))
    problems.push(`${path} is there twice.`)
  if (paths.length + answer.needs.length === 0 && problems.length === 0)
    problems.push('There is nothing in the answer.')
  return problems.length === 0 ? answer : { ok: false, problems }
}

/** On the same line, or on the one after it. @type {(what: string, after: string[]) => string[]} */
function needIn(what, after) {
  const next = after.find((line) => line.trim() !== '')?.trim() ?? ''
  const need = what.trim() || (ORDER.test(next) ? '' : next)
  return need === '' ? [] : [need]
}

/** @type {(answer: Answer, problems: string[], order: string, path: string, lines: string[]) => void} */
function take(answer, problems, order, path, lines) {
  const isFenced = lines[0]?.startsWith('```') && lines.at(-1)?.trimEnd() === '```'
  const body = (isFenced ? lines.slice(1, -1) : lines).map((line) => line + '\n').join('')
  if (order === 'FILE') {
    answer.files.push({ path, content: body })
    return
  }
  const parts = [...body.matchAll(PART)].map(([, old = '', now = '']) => ({ old, now }))
  if (parts.length === 0 || body.replaceAll(PART, '').trim() !== '') {
    problems.push(
      `The change of ${path} must be made of "<<<<<<< SEARCH", "=======" and ">>>>>>> REPLACE", and no more.`,
    )
  } else answer.edits.push({ path, parts })
}

/**
 * All of the answer, or nothing of it.
 * @param {Answer} answer
 * @param {Record<string, string>} files as the model saw them
 * @returns {{ changed: Record<string, string>, problems: string[] }}
 */
export function applyAnswer(answer, files) {
  /** @type {string[]} */
  const problems = []
  /** @type {[string, string][]} */
  const changed = answer.files.map(({ path, content }) => [path, content])
  for (const { path, parts } of answer.edits) {
    let text = Object.hasOwn(files, path) ? files[path] : undefined
    if (text === undefined) {
      problems.push(`${path}: there is no such file to change. Write it whole.`)
      continue
    }
    for (const { old, now } of parts) {
      const problem = whyNot(text, old)
      if (problem) problems.push(`${path}: ${problem}\n${old}`)
      // A function, because a text may have a $& of its own.
      else text = text.replace(old, () => now)
    }
    changed.push([path, text])
  }
  return problems.length === 0 ? { changed: Object.fromEntries(changed), problems } : { changed: {}, problems }
}

/** @type {(text: string, old: string) => string | null} */
function whyNot(text, old) {
  if (old === '') return 'the part to look for is empty.'
  const at = text.indexOf(old)
  if (at < 0) return 'this part is not there, letter for letter:'
  return text.includes(old, at + 1) ? 'this part is there more than once. Take more lines around it:' : null
}
