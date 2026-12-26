import { Buffer } from 'node:buffer'
import { designCalled } from './designs.js'
import { ALL, isMore } from './more-flows.js'
import { listOfRoutes } from './untrusted.js'
/** @import { Design } from './untrusted.js' */

/**
 * How far a design came: where each flow stopped, with 0 for the end, which pages were seen, and what was wrong there.
 *
 * @typedef {{ id: string, flows: Record<string, number>, pages: string[], troubled: string[] }} Come
 * @typedef {{ commit: string, designs: Come[] }} Last
 */

const MARK = /^<!-- integrate-it:last:([\w-]{1,8000}) -->$/m
const COMMIT = /^[0-9a-f]{7}$/
const STEPS_MAX = 30

/** @param {Design} design @returns {Come} */
function comeOf({ id, flows, pages, tour }) {
  const troubled = tour.flatMap(({ steps }) => steps.filter(({ page, trouble }) => page && trouble))
  return {
    id,
    flows: Object.fromEntries(flows.map((flow) => [flow.id, flow.stoppedAt ?? 0])),
    pages: [...new Set([...pages, ...tour.flatMap(({ steps }) => steps.flatMap(({ page }) => (page ? [page] : [])))])],
    troubled: [...new Set(troubled.map(({ page }) => page))],
  }
}

/**
 * What the next run is compared with. What wasn't played this time stays as it was.
 *
 * @param {Design[]} played
 * @param {string} commit
 * @param {Last | null} last
 * @returns {Last | null}
 */
export function nextLast(played, commit, last) {
  const fresh = played.filter(({ flows, tour }) => flows.length + tour.length > 0).map(comeOf)
  if (fresh.length === 0) return last
  const older = (last?.designs ?? []).filter(({ id }) => !fresh.some((one) => one.id === id))
  const kept = fresh.map((one) => {
    const was = find(last, one.id)
    const isCut = played.some((design) => design.id === one.id && design.isCut)
    const pages = isCut ? [...new Set([...(was?.pages ?? []), ...one.pages])] : one.pages
    return { ...one, pages, flows: { ...was?.flows, ...one.flows } }
  })
  return { commit: commit.slice(0, 7), designs: [...older, ...kept] }
}

/** @param {Last | null} last @param {string} id */
const find = (last, id) => last?.designs.find((one) => one.id === id)

/** Written where nobody sees it, in our own comment. @param {Last} last */
export function markOf(last) {
  const mark = `<!-- integrate-it:last:${Buffer.from(JSON.stringify(last)).toString('base64url')} -->`
  return MARK.test(mark) ? mark : ''
}

/** Whoever may write here can change our comment, so of this too only what we know is used. @param {string} text @returns {Last | null} */
export function lastIn(text) {
  try {
    const { commit, designs } = JSON.parse(Buffer.from(MARK.exec(text)?.[1] ?? '', 'base64url').toString())
    if (!COMMIT.test(commit) || !Array.isArray(designs)) return null
    return { commit, designs: designs.slice(0, 10).flatMap(readCome) }
  } catch {
    return null
  }
}

/** @param {any} come @returns {Come[]} */
function readCome(come) {
  if (!designCalled(come?.id)) return []
  const flows = ALL.map(({ id }) => [id, come.flows?.[id]]).filter(
    ([, at]) => Number.isInteger(at) && at >= 0 && at <= STEPS_MAX,
  )
  const [pages, troubled] = [listOfRoutes(come.pages), listOfRoutes(come.troubled)]
  return [{ id: come.id, flows: Object.fromEntries(flows), pages, troubled }]
}

/** @param {number} at */
const isEnd = (at) => at === 0
/** @param {number} at */
const where = (at) => (isEnd(at) ? 'to the end' : `to step ${String(at)}`)
/** @param {string[]} routes */
const named = (routes) => routes.map((route) => `\`${route}\``).join(', ')

/**
 * What a design has now that it hadn't in the last run, and what it had then. Nothing when it wasn't played before.
 *
 * @param {Design} design
 * @param {Last | null} last
 */
export function aboutNews(design, last) {
  const [was, is] = [find(last, design.id), comeOf(design)]
  if (!last || !was) return []
  const both = ALL.flatMap(({ id, title }) => {
    const [before, now] = [was.flows[id], is.flows[id]]
    return before === undefined || now === undefined || before === now ? [] : [{ id, title, before, now }]
  })
  const isFurther = (/** @type {{ before: number, now: number }} */ { before, now }) =>
    isEnd(now) || (!isEnd(before) && now > before)
  const lines = [
    ...says('🆕 New pages: ', named(is.pages.filter((page) => !was.pages.includes(page)))),
    ...both.filter(isFurther).map(({ title, now }) => `- ⬆️ **${title}** got further, ${where(now)}`),
    ...says(
      '⬆️ Better now: ',
      named(was.troubled.filter((page) => is.pages.includes(page) && !is.troubled.includes(page))),
    ),
    ...both
      .filter((flow) => !isFurther(flow) && !(isMore(flow.id) && !isEnd(flow.before)))
      .map(({ title, before, now }) => `- 🛑 **${title}** broke: it went ${where(before)}, and now only ${where(now)}`),
    ...says(
      '🛑 Broke: ',
      named(is.troubled.filter((page) => was.pages.includes(page) && !was.troubled.includes(page))),
    ),
    ...says('▫️ Not seen any more: ', named(design.isCut ? [] : was.pages.filter((page) => !is.pages.includes(page)))),
  ]
  const since = `Since the last run, at ${last.commit}`
  return [lines.length === 0 ? `${since}, nothing changed.` : `**${since}:**\n\n${lines.join('\n')}`]
}

/** @param {string} what @param {string} which */
const says = (what, which) => (which === '' ? [] : [`- ${what}${which}`])
