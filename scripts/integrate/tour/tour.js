import { orStopped } from '../eventually.js'
import { addressesIn, toTry } from './addresses.js'
import { pagesFor, share, waysInFirst } from './find.js'
import { guide } from './guide.js'
import { PARTS } from './parts.js'
import { TRIES, tries } from './tries.js'
/** @import { Tab } from '../browser.js' */
/** @import { Asked } from '../gaps.js' */
/** @import { Take } from '../play.js' */
/** @import { PlayedFlow } from '../play-design.js' */
/** @import { Guide } from './guide.js' */
/** @import { Page } from './find.js' */

/** @typedef {{ n: number, name: string, says: string, trouble?: string }} Stop */
/** @typedef {{ id: string, steps: Stop[] }} Toured */

/**
 * Opens every page that a design really has, for whoever may see it, and tries what everybody does at first. What the
 * flows have shown already is left out.
 *
 * @param {{
 *   code: string, link: string | null, origin: string, folder: string, pace: number, flows: PlayedFlow[], been: Set<string>,
 *   requests: Asked[], house: any, phoneOf: (whose?: string) => Promise<Tab>, isOver: () => boolean,
 *   at: (flow: string, step: number) => void, onPart: (take: Take, part: Toured) => Promise<void>, note: (text: string) => Promise<void>,
 *   stop?: AbortSignal,
 * }} where
 * @returns {Promise<boolean>} whether something was left out, because the time was up
 */
export async function tour({
  code,
  link,
  origin,
  folder,
  pace,
  flows,
  been,
  requests,
  house,
  phoneOf,
  isOver,
  at,
  onPart,
  note,
  stop,
}) {
  const isPlayed = (/** @type {string} */ id) => flows.some((flow) => flow.id === id && flow.stoppedAt === null)
  let isCut = false
  /** @param {string} id @param {(guide: Guide) => Promise<unknown>} goes @param {string} [whose] */
  async function films(id, goes, whose) {
    const part = PARTS.find((one) => one.id === id)
    if (!part) return
    if (isOver()) {
      isCut = true
      return note(`${id}: the time was up`)
    }
    at(id, 1)
    const tab = await phoneOf(whose)
    const one = await guide(tab, part, { folder, pace, requests, onStep: (n) => at(id, n) })
    await orStopped(goes(one), stop).catch((error) => note(`${id}: ${error.stack}`))
    const take = await one.ends()
    await tab.close()
    for (const error of take.errors) await note(`${id}, the page: ${error}`)
    const steps = take.steps.map(({ n, name, says, trouble }) => ({ n, name, says, ...(trouble && { trouble }) }))
    if (steps.length > 0) await onPart(take, { id, steps })
  }
  /** @param {Page[]} pages @param {Guide} guide */
  async function opensAll(pages, { opens }) {
    for (const { path } of pages) {
      if (isOver()) isCut = true
      else await opens(`${origin}${path}`)
    }
  }

  if (isOver()) return true
  at('tour', 1)
  const found = addressesIn(code)
  const isAsked = (/** @type {string} */ path) => house.isAsked(`/v1${path}`)
  const [invited, asked] = [await house.invited(), link ?? (await house.asked())]
  const isLinked = (/** @type {Page} */ { path }) => [invited, asked].some((one) => new URL(one).pathname === path)
  const own = (/** @type {Page[]} */ pages) => pages.filter((page) => !isLinked(page) && !been.has(page.route))

  // His link opens only until his first story is told, and the family has something to look at only after it.
  if (!isPlayed('answer')) await films('tourlink', ({ opens }) => opens(asked))
  if (!isOver() && !(await house.hasNews())) await house.answered(asked)
  const addresses = toTry(found, await house.ids(), isAsked)
  const member = await pagesFor(origin, addresses, () => phoneOf('Arjun'), isOver)
  const known = waysInFirst([...addresses, ...member.pages.map(({ path }) => path)])
  const nobody = await pagesFor(origin, known, () => phoneOf(), isOver)
  isCut ||= member.isCut || nobody.isCut
  const pages = share(own(nobody.pages), own(member.pages))

  if (pages.nobody.length > 0 || !isPlayed('ask'))
    await films('tournobody', async (guide) => {
      await opensAll(pages.nobody, guide)
      if (isPlayed('ask')) return
      await guide.opens(`${origin}/`)
      await tries(guide, TRIES.signIn)
    })
  if (!isPlayed('begin')) {
    await films('tournew', async (guide) => {
      await guide.opens(`${origin}/`)
      for (const what of [TRIES.signUp, TRIES.start, TRIES.invite]) if (!(await tries(guide, what))) return
    })
    await films('tourinvited', async (guide) => {
      await guide.opens(invited)
      await tries(guide, TRIES.join)
    })
  }
  if (pages.member.length > 0) await films('tourmember', (guide) => opensAll(pages.member, guide), 'Arjun')
  return isCut
}
