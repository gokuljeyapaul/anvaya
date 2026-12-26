import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FLOWS } from '../integrate/flows.js'

/**
 * What a design lacks for being online, by what Vite built. A step only has to be written in its code: whether it works
 * is seen when the flows are played, and in tests/browser/goes-online.test.ts.
 *
 * @param {string} built its folder
 * @returns {string[]}
 */
export function whatIsMissing(built) {
  const page = readFileSync(join(built, 'index.html'), 'utf8')
  const code = readdirSync(built, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.js'))
    .map((name) => readFileSync(join(built, name), 'utf8'))
    .join('\n')
  const steps = FLOWS.flatMap((flow) => flow.steps.filter(({ optional }) => !optional).map(({ name }) => name))
  const missing = [...new Set(steps)].filter((name) => !isWritten(code, name))
  return [
    ...(/<title>[^<]*\S[^<]*<\/title>/.test(page) ? [] : ['a title in index.html']),
    ...(hasIcon(page, built) ? [] : ['an icon, linked in index.html with rel="icon"']),
    ...(missing.length > 0 ? [`these steps of docs/FRONTEND.md: ${missing.join(', ')}`] : []),
  ]
}

/** As a whole, or put together from the name of the page and the rest: `${page}.record`. @param {string} code @param {string} name */
function isWritten(code, name) {
  const [page = '', rest = ''] = name.split('.')
  const has = (/** @type {string} */ before, /** @type {string} */ what) =>
    new RegExp(`${before}${what.replaceAll('.', '\\.')}["'\`]`).test(code)
  return has('["\'`]', name) || (has('["\'`]', page) && has('(?:\\}\\.|["\'`])', rest))
}

/** Without one, every browser asks for /favicon.ico and gets the page. @param {string} page @param {string} built */
function hasIcon(page, built) {
  const link = page.match(/<link\b[^>]*>/g)?.find((one) => /\brel="(?:shortcut )?icon"/.test(one)) ?? ''
  const file = /\bhref="\/([^"?#]+)/.exec(link)?.[1]
  return file !== undefined && existsSync(join(built, file))
}
