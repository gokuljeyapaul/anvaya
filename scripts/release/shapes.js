/**
 * Compares two shapes as JSON Schema has them. Going in, everything that was taken before has to be taken still. Coming
 * out, nothing may come that a reader from before doesn't know. What this doesn't understand counts as broken.
 *
 * @typedef {{ before: any, after: any, changed: Set<string>, way: 'in' | 'out' }} Look
 * @typedef {{ broken: string[], added: string[] }} Found
 */
const ONLY_WORDS = ['description', 'title', 'summary', 'examples', 'default', 'deprecated']
const LEAST = ['minLength', 'minimum', 'exclusiveMinimum', 'minItems']
const MOST = ['maxLength', 'maximum', 'exclusiveMaximum', 'maxItems']
const KNOWN = [
  ...['type', 'enum', 'const', 'properties', 'required', 'items', 'anyOf', 'oneOf', 'from', 'pattern', 'format'],
  ...[...ONLY_WORDS, ...LEAST, ...MOST],
]

/** @param {any} was @param {any} is @param {Look} look @returns {Found} */
export const problemsBetween = (was, is, look) => compare(was, is, { ...look, at: '', inList: false, seen: new Set() })

/** The shared shapes that aren't what they were, also because of one inside them. @param {any} before @param {any} after */
export function changedShapes(before, after) {
  const [old, now] = [before, after].map((one) => one.components?.schemas ?? {})
  const names = Object.keys({ ...old, ...now })
  const changed = new Set(names.filter((name) => JSON.stringify(old[name]) !== JSON.stringify(now[name])))
  for (let size = -1; size !== changed.size;) {
    size = changed.size
    for (const name of names) if (mentions(now[name], changed)) changed.add(name)
  }
  return changed
}

/** @param {unknown} schema @param {Set<string>} names */
const mentions = (schema, names) =>
  [...(JSON.stringify(schema) ?? '').matchAll(/"#\/components\/schemas\/([^"]+)"/g)].some(([, name = '']) =>
    names.has(name),
  )

/** @typedef {Look & { at: string, inList: boolean, seen: Set<string> }} Place */

/** @param {any} was @param {any} is @param {Place} place @returns {Found} */
function compare(was, is, place) {
  if (JSON.stringify(was) === JSON.stringify(is) && !mentions(is, place.changed)) return nothing()
  const [old, now] = [variantsOf(was, place.before), variantsOf(is, place.after)]
  const isIn = place.way === 'in'
  const [these, those] = isIn ? [old, now] : [now, old]
  const all = nothing()
  for (const one of these) {
    if (!isIn && isNewKind(one, old, place)) {
      all.added.push(`a new kind of ${place.at || 'thing'} in a list`)
      continue
    }
    const tries = sameKind(one, those).map((other) =>
      isIn ? compareOne(one, other, place) : compareOne(other, one, place),
    )
    const best = tries.toSorted((a, b) => a.broken.length - b.broken.length || a.added.length - b.added.length)[0] ?? {
      broken: [`${place.at || 'it'} can be something else now`],
      added: [],
    }
    all.broken.push(...best.broken)
    all.added.push(...best.added)
  }
  if (isIn && now.length > old.length) all.added.push(`${place.at || 'it'} can be something more`)
  return all
}

/** @returns {Found} */
const nothing = () => ({ broken: [], added: [] })

/** Each thing it can be, on its own. @param {any} schema @param {any} document @returns {any[]} */
function variantsOf(schema, document) {
  if (schema?.$ref) {
    const shared = variantsOf(document.components.schemas[schema.$ref.split('/').at(-1)], document)
    return shared.map((one) => ({ ...one, from: one.from ?? schema.$ref }))
  }
  const { anyOf, oneOf, ...rest } = schema ?? {}
  if (anyOf ?? oneOf)
    return (anyOf ?? oneOf).flatMap((/** @type {any} */ one) => variantsOf({ ...rest, ...one }, document))
  if (Array.isArray(rest.type)) return rest.type.map((/** @type {string} */ type) => ({ ...rest, type }))
  return ['const' in rest ? { ...rest, enum: [rest.const], const: undefined } : rest]
}

/** @param {any} variant @returns {string[]} */
const kindsOf = ({ properties }) => properties?.kind?.enum ?? [properties?.kind?.const].filter(Boolean)

/** A letter is compared with letters, or something that a story lost would look as if it had become a letter. */
function sameKind(/** @type {any} */ one, /** @type {any[]} */ others) {
  const kinds = kindsOf(one)
  const same = others.filter((other) => kindsOf(other).some((kind) => kinds.includes(kind)))
  return same.length > 0 ? same : others
}

/** Every app skips a kind that it doesn't know, in a list and nowhere else. @param {any} one @param {any[]} old @param {Place} place */
function isNewKind(one, old, { inList }) {
  const kinds = kindsOf(one)
  if (!inList || kinds.length === 0 || old.length < 2) return false
  return old.every((variant) => kindsOf(variant).length > 0 && !kindsOf(variant).some((kind) => kinds.includes(kind)))
}

/** @param {any} was @param {any} is @param {Place} place @returns {Found} */
function compareOne(was, is, place) {
  const at = place.at || 'it'
  const both = `${was.from} ${is.from} ${place.inList}`
  // A shape that is inside itself is being compared already, further out.
  if (was.from && is.from && place.seen.has(both)) return nothing()
  place = { ...place, seen: new Set([...place.seen, both]) }
  const [narrow, wide] = place.way === 'in' ? [was, is] : [is, was]
  if (narrow.type !== wide.type && !(narrow.type === 'integer' && wide.type === 'number') && wide.type !== undefined)
    return { broken: [`${at} was ${was.type ?? 'anything'} and is ${is.type ?? 'anything'}`], added: [] }
  const all = nothing()
  all.broken.push(...compareValues(narrow, wide, place, all.added), ...compareLimits(was, is, place))
  all.broken.push(
    ...[...new Set([...Object.keys(was), ...Object.keys(is)])]
      .filter((key) => !KNOWN.includes(key) && JSON.stringify(was[key]) !== JSON.stringify(is[key]))
      .map((key) => `${at} has another ${key}`),
  )
  const inside = [compareFields(was, is, place)]
  if (was.items || is.items) inside.push(compare(was.items ?? {}, is.items ?? {}, { ...place, inList: true }))
  for (const { broken, added } of inside) {
    all.broken.push(...broken)
    all.added.push(...added)
  }
  return all
}

/** @param {any} narrow @param {any} wide @param {Place} place @param {string[]} added */
function compareValues(narrow, wide, { at, way, inList }, added) {
  if (!wide.enum) return []
  if (!narrow.enum) return [`${at || 'it'} ${way === 'in' ? 'takes only some values now' : 'can have any value now'}`]
  const others = narrow.enum.filter((/** @type {unknown} */ one) => !wide.enum.includes(one)).map(String)
  if (others.length === 0) return []
  const values = others.join(', ')
  if (way === 'out' && inList && at.endsWith('kind')) {
    added.push(`${at} can be ${values}`)
    return []
  }
  return [
    way === 'in' ? `${at || 'it'} no longer takes ${values}` : `${at || 'it'} can be ${values}, which nobody knows`,
  ]
}

/** A tighter limit for what goes in, or another format. @param {any} was @param {any} is @param {Place} place */
function compareLimits(was, is, { at, way }) {
  const wrong = []
  const [first, second] = way === 'in' ? [is, was] : [was, is]
  for (const key of ['pattern', 'format']) if (first[key] !== undefined && first[key] !== second[key]) wrong.push(key)
  if (way === 'in') {
    wrong.push(...LEAST.filter((key) => is[key] !== undefined && is[key] > (was[key] ?? -Infinity)))
    wrong.push(...MOST.filter((key) => is[key] !== undefined && is[key] < (was[key] ?? Infinity)))
  }
  return wrong.map((key) => `${at || 'it'} has a stricter ${key}`)
}

/** @param {any} was @param {any} is @param {Place} place @returns {Found} */
function compareFields(was, is, place) {
  const all = nothing()
  const [old, now] = [was.properties ?? {}, is.properties ?? {}]
  const [needed, needs] = [was.required ?? [], is.required ?? []]
  const isIn = place.way === 'in'
  const nameOf = (/** @type {string} */ name) => (place.at ? `${place.at}.${name}` : name)
  for (const name of Object.keys(old)) {
    if (!(name in now)) {
      all.broken.push(`${nameOf(name)} is gone from ${isIn ? 'what it takes' : 'the answer'}`)
      continue
    }
    if (!isIn && needed.includes(name) && !needs.includes(name)) all.broken.push(`${nameOf(name)} may be missing now`)
    const isKindInList = place.inList && name === 'kind'
    const { broken, added } = compare(old[name], now[name], { ...place, at: nameOf(name), inList: isKindInList })
    all.broken.push(...broken)
    all.added.push(...added)
  }
  for (const name of needs) if (isIn && !needed.includes(name)) all.broken.push(`it needs ${nameOf(name)} now`)
  for (const name of Object.keys(now)) {
    if (!(name in old) && !(isIn && needs.includes(name)))
      all.added.push(`${nameOf(name)}, new in ${isIn ? 'what it takes' : 'the answer'}`)
  }
  return all
}
