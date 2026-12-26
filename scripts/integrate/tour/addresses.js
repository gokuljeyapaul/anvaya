import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

/** An address that is written out in the code: '/circle', "/me/voice". */
const WHOLE = /(["'`])(\/[a-z][\w-]*(?:\/[a-z][\w-]*){0,3})\1/g
/** What comes before something of somebody's: `/threads/${id}`, or /^\/threads\/([0-9a-f-]+)$/. */
const BEGINS = [
  /(["'`])(\/[a-z][\w-]*(?:\/[a-z][\w-]*){0,2}\/)(?:\1|\$\{)/g,
  /\^(\\\/[a-z][\w-]*(?:\\\/[a-z][\w-]*){0,2}\\\/)[([]/g,
]
const NO_PAGE = /^\/(?:api|assets|files|v\d+)(?:\/|$)|^\/index$/
const MOST = 150

/**
 * Every address that the code of a design has in it. Which of them open a page is found out in the running app: the
 * requests to the backend look the same.
 *
 * @param {string} code
 */
export function addressesIn(code) {
  const whole = [...code.matchAll(WHOLE)].map(([, , path = '']) => path)
  const [written = /./g, matched = /./g] = BEGINS
  const begins = [
    ...[...code.matchAll(written)].map(([, , path = '']) => path),
    ...[...code.matchAll(matched)].map(([, path = '']) => path.replaceAll('\\/', '/')),
  ]
  const pages = (/** @type {string[]} */ all) => [...new Set(all)].filter((path) => !NO_PAGE.test(path)).slice(0, MOST)
  return { whole: pages(whole), begins: pages(begins) }
}

/** @param {string} folder what Vite built */
export async function codeOf(folder) {
  const names = (await readdir(folder, { recursive: true })).filter((name) => name.endsWith('.js'))
  return (await Promise.all(names.map((name) => readFile(join(folder, name), 'utf8')))).join('\n')
}

/**
 * The addresses to try, with those first that the backend doesn't have too.
 *
 * @param {ReturnType<typeof addressesIn>} found
 * @param {string[]} ids of things that whoever looks may see
 * @param {(path: string) => boolean} isAsked whether it is a request to the backend
 */
export function toTry({ whole, begins }, ids, isAsked) {
  const [ours, theirs] = [whole.filter((path) => !isAsked(path)), whole.filter(isAsked)]
  return ['/', ...ours, ...begins.flatMap((begin) => ids.map((id) => begin + id)), ...theirs]
}
