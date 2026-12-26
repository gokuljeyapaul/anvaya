import { changedShapes, problemsBetween } from './shapes.js'

/**
 * What changed for a screen that is still open in somebody's browser. docs/API.md, "The version", says what breaks it.
 *
 * @typedef {{ broken: string[], added: string[] }} Compared
 * @param {any} before the OpenAPI document of the last release
 * @param {any} after the one of now
 * @returns {Compared}
 */
export function compareContracts(before, after) {
  const [old, now] = [requestsIn(before), requestsIn(after)]
  /** @type {Compared} */
  const all = { broken: [], added: [] }
  const documents = { before, after, changed: changedShapes(before, after) }
  for (const [address, was] of old) {
    const is = now.get(address)
    if (!is) {
      all.broken.push(`${was.name}: the request ${address} is gone`)
      continue
    }
    const { broken, added } = compareRequests(was, is, documents)
    all.broken.push(...broken.map((what) => `${was.name}: ${what}`))
    all.added.push(...added.map((what) => `${was.name}: ${what}`))
  }
  for (const [address, is] of now) if (!old.has(address)) all.added.push(`${is.name}: a new request, ${address}`)
  all.broken.push(...compareRefusals(before, after))
  return { broken: [...new Set(all.broken)], added: [...new Set(all.added)] }
}

/** @typedef {{ name: string, needs: string, input: any, answers: Record<string, any> }} Asked */

/** @param {any} document @returns {Map<string, Asked>} */
function requestsIn(document) {
  const found = new Map()
  for (const [path, methods] of Object.entries(document.paths)) {
    for (const [method, one] of Object.entries(/** @type {Record<string, any>} */ (methods))) {
      const good = Object.entries(/** @type {Record<string, any>} */ (one.responses)).filter(([status]) => status < '3')
      // How a thing in the address is called there is nobody's business but ours.
      const address = `${method.toUpperCase()} ${path.replaceAll(/\{\w+\}/g, '{}')}`
      found.set(address, {
        name: one.operationId,
        needs: JSON.stringify(one.security ?? []),
        input: inputOf(one),
        answers: Object.fromEntries(
          good.map(([status, { content }]) => [status, content?.['application/json']?.schema]),
        ),
      })
    }
  }
  return found
}

/** What is in the address and in the body, as one thing. @param {any} request */
function inputOf({ parameters = [], requestBody }) {
  const inPath = parameters.filter((/** @type {any} */ one) => one.in !== 'path')
  const body = requestBody?.content?.['application/json']?.schema ?? {}
  return {
    ...body,
    type: 'object',
    properties: {
      ...body.properties,
      ...Object.fromEntries(inPath.map((/** @type {any} */ { name, schema }) => [name, schema])),
    },
    required: [
      ...(body.required ?? []),
      ...inPath.filter((/** @type {any} */ one) => one.required).map((/** @type {any} */ { name }) => name),
    ],
  }
}

/** @param {Asked} was @param {Asked} is @param {{ before: any, after: any, changed: Set<string> }} documents @returns {Compared} */
function compareRequests(was, is, documents) {
  const input = problemsBetween(was.input, is.input, { ...documents, way: 'in' })
  const all = { broken: [...input.broken], added: [...input.added] }
  if (was.needs !== is.needs && is.needs !== '[]') all.broken.push('somebody else may ask it now')
  for (const [status, schema] of Object.entries(is.answers)) {
    if (!(status in was.answers)) all.broken.push(`it now answers ${status}`)
    else if (was.answers[status] !== undefined) {
      const answer = problemsBetween(was.answers[status], schema ?? {}, { ...documents, way: 'out' })
      all.broken.push(...answer.broken)
      all.added.push(...answer.added)
    }
  }
  return all
}

/** An app may know a code by its status only, so a code never moves. @param {any} before @param {any} after */
function compareRefusals(before, after) {
  const [old, now] = [refusalsIn(before), refusalsIn(after)]
  return [...old].flatMap(([code, status]) => {
    const other = now.get(code)
    return other !== undefined && other !== status ? [`The refusal ${code} was ${status} and is ${other}`] : []
  })
}

/** @param {any} document @returns {Map<string, number>} */
function refusalsIn(document) {
  const all = Object.values(document.components?.responses ?? {}).flatMap((/** @type {any} */ { content }) => {
    const [{ schema } = { schema: {} }] = /** @type {any[]} */ (Object.values(content ?? {}))
    const { code, status } = schema.properties ?? {}
    return (code?.enum ?? []).map((/** @type {string} */ one) => [one, status?.const])
  })
  return new Map(all)
}
