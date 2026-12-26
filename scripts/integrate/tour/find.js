import { routeOf } from '../gaps.js'
import { PHONE } from '../play.js'
import { settled } from './guide.js'
/** @import { Tab } from '../browser.js' */
/** @import { Seen } from './see.js' */

/** @typedef {{ path: string, route: string, seen: Seen }} Page */

const AT_ONCE = 3
const FINDS_WITHIN_MS = 45_000
/** No design has this one. What is shown there is what is shown wherever nothing is. */
const NOWHERE = '/there-is-no-such-page'

/** What is on it, whichever address it was asked by. @param {Seen} seen */
const lookOf = ({ text, path }) => text.replaceAll(path, '')
/** @param {Page[]} pages @param {Page} page */
const hasLike = (pages, { route, seen }) =>
  pages.some((other) => other.route === route || lookOf(other.seen) === lookOf(seen))

/**
 * Which of these addresses really open a page for whoever holds such a phone, by opening them. What the pages lead to is
 * looked at too.
 *
 * @param {string} origin
 * @param {string[]} addresses the most likely first
 * @param {() => Promise<Tab>} newPhone
 * @param {() => boolean} isOver whether there is no time for it any more
 * @returns {Promise<{ pages: Page[], isCut: boolean }>} `isCut` when some weren't looked at
 */
export async function pagesFor(origin, addresses, newPhone, isOver) {
  const until = Date.now() + FINDS_WITHIN_MS
  const isEnd = () => Date.now() > until || isOver()
  const phones = await Promise.all(Array.from({ length: AT_ONCE }, newPhone))
  const [first] = phones
  if (!first) return { pages: [], isCut: true }
  const { width, height } = PHONE
  for (const phone of phones)
    await phone.ask('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true })
  const look = async (/** @type {Tab} */ phone, /** @type {string} */ path) => {
    await phone.ask('Page.navigate', { url: `${origin}${path}` })
    return settled(phone)
  }
  const nowhere = await look(first, NOWHERE)
  const left = [...addresses]
  const known = new Set(left)
  /** @type {Page[]} */
  const found = []
  const looks = async (/** @type {Tab} */ phone) => {
    while (left.length > 0 && !isEnd()) {
      const path = left.shift() ?? '/'
      if (found.some(({ route }) => route === routeOf(path))) continue
      const seen = await look(phone, path)
      if (!seen || (path !== '/' && nowhere && lookOf(seen) === lookOf(nowhere))) continue
      found.push({ path, route: routeOf(path), seen })
      for (const link of seen.links) {
        if (known.has(link)) continue
        known.add(link)
        left.push(link)
      }
    }
  }
  await Promise.all(phones.map(looks))
  for (const phone of phones) await phone.close()
  // In the order they were asked for, however long each took.
  const order = [...known]
  found.sort((one, other) => order.indexOf(one.path) - order.indexOf(other.path))
  const pages = found.filter(
    (page, i) =>
      found.findIndex(({ route }) => route === page.route) === i &&
      found.findIndex(({ seen }) => lookOf(seen) === lookOf(page.seen)) === i,
  )
  return { pages, isCut: left.length > 0 }
}

const WAY_IN = /sign|log|join|reset|password|welcome|start|account/

/** First what somebody without an account would open. @param {string[]} addresses */
export const waysInFirst = (addresses) => [
  '/',
  ...addresses.filter((path) => path !== '/' && WAY_IN.test(path)),
  ...addresses.filter((path) => path !== '/' && !WAY_IN.test(path)),
]

/**
 * Whose page each is. Some designs draw a page for everybody, and then it is shown where it belongs: the ways in to
 * whoever isn't signed in, and the rest to the family.
 *
 * @param {Page[]} nobody @param {Page[]} member
 */
export function share(nobody, member) {
  const theirs = nobody.filter((page) => page.path === '/' || page.seen.asksWho || !hasLike(member, page))
  return { nobody: theirs, member: member.filter((page) => page.path === '/' || !hasLike(theirs, page)) }
}
