import { posix } from 'node:path'
import { settings } from './settings.js'

/** Plain names only, so that no other way of writing a path means another file. */
const PLAIN_PATH = /^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)+[A-Za-z0-9_-][A-Za-z0-9._-]*\.tsx?$/
const NOT_OURS = /\.(?:test|spec|config|d)\.tsx?$|(?:^|\/)(?:node_modules|tests?|__tests__)\//
const PACKAGES = ['react', 'react-dom/client', '@anvaya/shared']
/** What a design may import of the website's own code. */
const CODE = /^web\/src\/(?:flows|api|copy|recording|listening|navigation|helper)(?:\/|$)/

/**
 * What an honest model does wrong, and the plain ways of a dishonest one. It is no wall by itself: that is made of the
 * jobs. The one with the key runs nothing of this, and the one that runs it has no key.
 * @type {[RegExp, string][]}
 */
const FORBIDDEN = [
  [
    /\bfetch\b|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|\bnew\s+(?:Shared)?Worker\b/,
    'Only the flows and web/src/api/client.ts ask for anything.',
  ],
  [/\b[a-z][a-z+.-]*:\/\/|["'`(=]\s*\/\/[\w[]/i, 'No web address belongs here.'],
  [/\bjavascript:|\bdata:[a-z]+\//i, 'No address with code or data in it.'],
  [
    /dangerouslySetInnerHTML|\b(?:inner|outer)HTML\b|insertAdjacentHTML|\bsrcDoc\b|document\s*\.\s*(?:write|createElement|cookie|domain)|<(?:iframe|script|object|embed)\b/i,
    'Only React puts things on the page.',
  ],
  [/\beval\b|\bFunction\s*\(|set(?:Timeout|Interval)\s*\(\s*["'`]/, 'No text becomes code.'],
  [/\bprocess\s*(?:\.|\[|\?\.)|\bimport\s*\.\s*meta\b|\bDeno\b/, 'Nothing here reads settings.'],
  [
    /\b(?:globalThis|window|self|document|top|parent)\s*(?:\?\.)?\s*\[|\bReflect\b|__proto__/,
    'Say plainly what you use.',
  ],
  [/\bimport\s*\(|\brequire\s*\(/, 'Import at the top of the file only.'],
  [/eslint-|@ts-(?:ignore|expect-error|nocheck)|@jsx|@vite/, 'Mend it instead of switching the check off.'],
  [/\b(?:local|session)Storage\b|\bindexedDB\b|\bserviceWorker\b|\bcaches\b/, 'Nothing is kept in the browser here.'],
  [/\\u|\\x[0-9a-f]/i, 'Write every letter as itself.'],
  [/baseUrl\s*:(?!\s*['"]\/api['"])/, "The backend is at '/api'."],
]
const IMPORT = /(?:\bfrom|\bimport)\s*(["'])(.*?)\1/g

/**
 * Why these files may not be used, in words the model can work with. `after` is everything it changed so far.
 * @param {{ before: Record<string, string>, after: Record<string, string>, folders: string[], others: string[] }} work
 *   `others` is what else lies in these folders and is no ordinary code: links, pictures.
 */
export function problemsWith({ before, after, folders, others }) {
  const paths = Object.keys(after)
  const refused = paths.filter((path) => !mayWrite(path, { files: Object.keys(before), folders, others }))
  if (refused.length > 0) {
    return refused.map(
      (path) => `You may not write ${JSON.stringify(path)}. Only .ts and .tsx in ${folders.join(', ')}.`,
    )
  }
  return [
    ...tooMuch(after),
    ...paths.flatMap((path) =>
      forbiddenIn(path, after[path] ?? '', (Object.hasOwn(before, path) && before[path]) || ''),
    ),
    ...lost(before, after),
  ]
}

/** @param {{ files: string[], folders: string[], others: string[] }} around @param {string} path */
function mayWrite(path, { files, folders, others }) {
  if (!PLAIN_PATH.test(path) || NOT_OURS.test(path)) return false
  if (posix.normalize(path) !== path || !folders.some((folder) => path.startsWith(folder))) return false
  return !others.includes(path) && ![...others, ...files].some((other) => path.startsWith(`${other}/`))
}

/** @param {Record<string, string>} after */
function tooMuch(after) {
  const { files, fileLetters, allLetters } = settings.size
  const all = Object.entries(after)
  const problems = all
    .filter(([, text]) => text.length > fileLetters)
    .map(([path]) => `${path} is too long: ${String(fileLetters)} letters at most.`)
  if (all.length > files) problems.push(`These are too many files: ${String(files)} at most.`)
  if (all.reduce((sum, [, text]) => sum + text.length, 0) > allLetters) {
    problems.push(`This is too much: ${String(allLetters)} letters at most in all files together.`)
  }
  return problems
}

/** What the designer had there already may stay, line by line. @type {(path: string, text: string, old: string) => string[]} */
function forbiddenIn(path, text, old) {
  const known = new Set(old.split('\n').map((line) => line.trim()))
  const lines = text.split('\n')
  const wrong = lines.flatMap((line, i) =>
    known.has(line.trim())
      ? []
      : FORBIDDEN.filter(([pattern]) => pattern.test(line)).map(
          ([, why]) => `${path}:${String(i + 1)}: ${why} Found: ${line.trim().slice(0, 120)}`,
        ),
  )
  // Once more over line ends, where a pattern may be cut in two.
  const kept = lines.filter((line) => !known.has(line.trim())).join(' ')
  const cut =
    wrong.length > 0 ? [] : FORBIDDEN.filter(([pattern]) => pattern.test(kept)).map(([, why]) => `${path}: ${why}`)
  const imports = [...text.matchAll(IMPORT)].flatMap(([, , from = '']) =>
    old.includes(`'${from}'`) || mayImport(path, from) ? [] : [`${path}: may not import ${JSON.stringify(from)}.`],
  )
  return [...wrong, ...cut, ...imports]
}

/** @type {(path: string, from: string) => boolean} */
function mayImport(path, from) {
  if (!from.startsWith('.')) return PACKAGES.includes(from)
  const target = posix.join(posix.dirname(path), from)
  return (
    CODE.test(target) ||
    Object.values(settings.designs)
      .flat()
      .some((folder) => target.startsWith(folder) && path.startsWith(folder))
  )
}

/**
 * The looks and the names of the steps are the designer's: they may move, or show only at times, but not go.
 * @type {(before: Record<string, string>, after: Record<string, string>) => string[]}
 */
function lost(before, after) {
  const files = Object.entries({ ...before, ...after }).filter(([path]) => /\.tsx?$/.test(path))
  const now = files.map(([, text]) => text).join('\n')
  const drawn = Object.keys(after)
    .flatMap((path) => (Object.hasOwn(before, path) && before[path]) || [])
    .join('\n')
  const marks = [...drawn.matchAll(/\b(className|data-step)="([^"]*)"/g)].flatMap(([, kind, names = '']) =>
    names.split(/\s+/).map((name) => ({ kind: String(kind), name })),
  )
  const there = new Set(now.split(/["'`\s{}]+/))
  const gone = marks.filter(({ name }) => name !== '' && !there.has(name)).map(({ kind, name }) => `${kind} ${name}`)
  return [...new Set(gone)].map((what) => `The design had the ${what}. Keep it, on the same thing.`)
}
