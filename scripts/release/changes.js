/**
 * What one change means, by plain rules: its title, its own words, and the files it touched.
 *
 * @typedef {[string, string][]} Files what git says happened to each (`A` is a new one), and its name
 * @typedef {{ number: number | null, title: string, body: string | null, author: string, link: string | null, files: Files }} Merged
 * @typedef {'new' | 'better' | 'repaired'} Kind
 * @typedef {{ number: number | null, title: string, author: string, link: string | null, kind: Kind, area: string, families: string, risky: string[] }} Change
 */

const SCREEN = 'On the screen'
/** The first one that fits, after the screens. */
const AREAS = /** @type {[string, RegExp][]} */ ([
  ['What the AI does', /^(?:evals|api\/src\/integrations\/(?:ollama|sarvam))\//],
  ['For families', /^(?:api\/src|shared\/src|db\/migrations)\//],
  ['Before it opens', /^teaser\//],
  ['Running Anvaya', /^(?:\.github\/workflows|scripts|api)\//],
])
export const AREA_NAMES = ['For families', SCREEN, 'What the AI does', 'Before it opens', 'Running Anvaya']
export const ELSEWHERE = 'Behind the scenes'
AREA_NAMES.push(ELSEWHERE)

const RISKS = /** @type {[string, RegExp][]} */ ([
  ['the database', /^db\/migrations\//],
  ['who may see what', /^api\/src\/access\//],
  ['what keeps people safe', /^api\/src\/.*\b(?:safety|reports?|blocks?|consent)\b/],
  ['signing in', /^api\/src\/.*\b(?:identity|passkeys?|sign-in|recovery)\b/],
])
const REPAIRED = /^(?:fix|repair|correct|mend)|\b(?:fix(?:ed|es)?|repair(?:ed|s)?|wrong|broken)\b/i
const FOR_FAMILIES = /^## What a person can do now[ \t]*\r?\n([^]*?)(?=^## |(?![^]))/m

/** @param {Merged} merged @param {string[]} [screens] every folder whose code people see @returns {Change} */
export function describeChange({ files, body, ...merged }, screens = ['web']) {
  const areas = areasWith(screens)
  const names = files.map(([, name]) => name)
  const [area] = areaOf(names, areas)
  const isNew = files.some(([how, name]) => how === 'A' && areas.some(([, place]) => place.test(name)))
  return {
    ...merged,
    kind: REPAIRED.test(merged.title) ? 'repaired' : isNew ? 'new' : 'better',
    area,
    families: (FOR_FAMILIES.exec(body ?? '')?.[1] ?? '').trim(),
    risky: risksIn(files),
  }
}

/** What could hurt most, by what was touched. @param {Files} files */
export const risksIn = (files) =>
  RISKS.filter(([, place]) => files.some(([, name]) => place.test(name))).map(([what]) => what)

/** @param {string[]} screens @returns {typeof AREAS} */
const areasWith = (screens) => [[SCREEN, new RegExp(`^(?:${screens.join('|')})/src/`)], ...AREAS]

/**
 * Where most of it happened. Tests and words about it count only when there is nothing else.
 *
 * @param {string[]} names
 * @param {typeof AREAS} areas
 */
function areaOf(names, areas) {
  const first = (/** @type {string} */ name) => areas.findIndex(([, place]) => place.test(name))
  const all = areas.map(([area], i) => ({ area, count: names.filter((name) => first(name) === i).length }))
  const most = all.toSorted((a, b) => b.count - a.count)[0]
  return [most && most.count > 0 ? most.area : ELSEWHERE]
}
