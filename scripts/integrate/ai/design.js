import { Said } from '../github.js'
import { settings } from './settings.js'

const CODE = /\.(?:tsx?|css)$/
/** @typedef {Pick<ReturnType<typeof import('./git.js').openRepository>, 'list' | 'read'>} Repository */

/**
 * A design, as text. What is no plain code is only named.
 * @param {Repository} repository
 * @param {string} sha
 * @param {string} name
 * @returns {import('./round.js').Design}
 */
export function findDesign(repository, sha, name) {
  const folders = Object.entries(settings.designs).find(([id]) => id === name)?.[1]
  if (!folders) throw new Said('There is no such design')
  const all = repository.list(sha, folders)
  const code = all.filter(
    ({ path, isFile, bytes }) => isFile && CODE.test(path) && bytes <= settings.size.promptLetters,
  )
  const files = Object.fromEntries(code.map(({ path }) => [path, repository.read(sha, path)]))
  return { files, others: all.map(({ path }) => path).filter((path) => !Object.hasOwn(files, path)), folders }
}

/**
 * What the model reads besides: documents, connecting code, and the requests that are named in it.
 * @param {Repository} repository
 * @param {string} sha
 * @param {Record<string, string>} design
 */
export function findReading(repository, sha, design) {
  const { documents, code, contract } = settings.reads
  const texts = (/** @type {string[]} */ paths) =>
    repository
      .list(sha, paths)
      .filter(({ path, isFile }) => isFile && /\.(?:tsx?|md)$/.test(path))
      .map(({ path }) => ({ path, text: repository.read(sha, path) }))
  const reading = [...texts(documents), ...texts(code)]
  const named = [...reading.map(({ text }) => text), ...Object.values(design)].join('\n')
  const requests = texts([contract])
    .map(({ path, text }) => ({ path, text: requestsIn(text, named) }))
    .filter(({ text }) => text !== '')
  return [...reading, ...requests]
}

/** The requests of a contract file that the code asks for, with what is said above them. @type {(text: string, named: string) => string} */
export function requestsIn(text, named) {
  const all = text.matchAll(/(?: {2}\/\*\*(?:(?!\*\/)[^])*\*\/\n)?^ {2}(\w+): \{\n[^]*?^ {2}\},\n/gm)
  return [...all].flatMap(([block, name]) => (named.includes(`'${String(name)}'`) ? [block] : [])).join('')
}
