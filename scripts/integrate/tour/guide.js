import { setTimeout as sleep } from 'node:timers/promises'
import { inPage } from '../browser.js'
import { routeOf } from '../gaps.js'
import { hideRing, showRing } from '../look.js'
import { prepare, startFilming, tap, write } from '../play.js'
import { readingTime } from '../subtitles.js'
import { TROUBLES } from './parts.js'
import { findField, findNamed, scrollCalmly, seePage } from './see.js'
/** @import { Tab } from '../browser.js' */
/** @import { Asked } from '../gaps.js' */
/** @import { Take } from '../play.js' */
/** @import { Seen } from './see.js' */

/** What is never tapped: it takes something away, or says no. */
export const TAKES_AWAY =
  /\b(?:leave|close|delete|remove|block|cancel|decline|(?:sign|log) ?out)\b|^no(?:$|[,.!]| thank)/i
const LOOKS_EVERY_MS = 100
const STILL_MS = 600
const COMES_WITHIN_MS = 7000
/** A wait longer than this is cut out of the film. */
const LONG_MS = 1000
const WAITING = /^\W*(?:loading|please wait|one moment)/i
/** What a page says when it was given something else than it thought. */
const ODD = /\[object Object\]|\bInvalid Date\b|\bundefined\b|\bNaN\b/
/** Beside the name of a page, less than this is no page yet. */
const LITTLE = 60

/** @typedef {keyof typeof TROUBLES} Trouble */

/** What is there once nothing moves any more. @param {Tab} tab @returns {Promise<Seen | null>} */
export async function settled(tab) {
  let [last, since] = [/** @type {Seen | null} */ (null), Date.now()]
  for (const end = Date.now() + COMES_WITHIN_MS; Date.now() < end; await sleep(LOOKS_EVERY_MS)) {
    const seen = await inPage(tab, seePage).catch(() => null)
    if (seen?.text !== last?.text || seen?.path !== last?.path) since = Date.now()
    last = seen
    if (seen && !seen.isEmpty && !WAITING.test(seen.text) && Date.now() - since >= STILL_MS) return seen
  }
  return last
}

/** @param {Seen} seen @param {Asked[]} asked since it was opened @param {number} broken how many errors it threw */
function troubleIn(seen, asked, broken) {
  if (seen.isEmpty) return 'empty'
  if (asked.some(({ status }) => status >= 500)) return 'fails'
  if (broken > 0) return 'broke'
  if (seen.alert !== '') return 'wrong'
  if (ODD.test(seen.text)) return 'odd'
  return seen.controls === 0 && seen.more < LITTLE ? 'little' : undefined
}

/** How a page is called: by what is written over it, and where it is. @param {Seen} seen */
export function nameOf({ title, path }) {
  const shown = routeOf(path).replaceAll(':id', '…')
  return title === '' ? shown : `${title} (${shown})`
}

/**
 * Films one part of the tour.
 *
 * @param {Tab} tab
 * @param {{ id: string, title: string }} about
 * @param {{ folder: string, pace: number, requests: Asked[], onStep: (n: number) => void }} how
 */
export async function guide(tab, { id, title }, { folder, pace, requests, onStep }) {
  const begun = Date.now()
  const now = () => Date.now() - begun
  const pause = (/** @type {number} */ ms) => sleep(ms * pace)
  /** @type {Take} */
  const take = {
    ...{ id, title, on: 'A tour of the pages', stoppedAt: null, steps: [], frames: [], waits: [], length: 0 },
    ...{ marks: [], errors: [], link: null, pages: new Set() },
  }
  await prepare(tab, take, folder, begun)
  await startFilming(tab)

  /** Chrome films only what moves, and under load it may leave out how a page that stands still looks. */
  async function looksOnce() {
    await tab.ask('Page.stopScreencast')
    await startFilming(tab)
  }
  /** @param {string} name @param {string} says @param {Trouble} [trouble] */
  async function step(name, says, trouble) {
    const n = take.steps.length + 1
    onStep(n)
    await looksOnce()
    const why = trouble && { trouble: TROUBLES[trouble] }
    const played = { n, name, says: says.slice(0, 160), at: now(), still: now(), ...why }
    take.steps.push(played)
    await pause(readingTime(says) * (trouble ? 0.8 : 0.5))
    played.still = now()
  }
  /** Until it is there, and without the wait in the film. */
  async function arrives() {
    const from = now()
    const seen = await settled(tab)
    if (take.steps.length === 0) take.waits = [{ from: 0, to: now() }]
    else if (now() - from > LONG_MS) take.waits.push({ from: from + LONG_MS / 2, to: now() })
    return seen
  }
  /** @param {{ requests: number, errors: number }} before */
  async function shows(before) {
    const seen = await arrives()
    if (!seen) return null
    const trouble = troubleIn(seen, requests.slice(before.requests), take.errors.length - before.errors)
    await step(routeOf(seen.path), nameOf(seen), trouble)
    await inPage(tab, scrollCalmly, pace).catch(() => {})
    await pause(400)
    return seen
  }
  const here = () => ({ requests: requests.length, errors: take.errors.length })
  return {
    take,
    step,
    arrives,
    requests,
    here,
    shows,
    /** @param {string} url */
    async opens(url) {
      const before = here()
      await tab.ask('Page.navigate', { url })
      return shows(before)
    },
    /** @param {{ of: string, words: string }[]} known @returns {Promise<number>} how many fields it filled in */
    async fills(known) {
      for (let count = 0; ; count += 1) {
        const field = await inPage(tab, findField, known).catch(() => null)
        if (!field || count > 8) return count
        if (count === 0) await step('fill', 'What it asks for is filled in')
        await write(tab, field, field.words, pace)
      }
    },
    /** @param {string[]} names @param {string[]} not @returns {Promise<string | null>} what it is called */
    async taps(names, not) {
      const thing = await inPage(tab, findNamed, names, not, TAKES_AWAY.source).catch(() => null)
      if (!thing) return null
      await inPage(tab, showRing, thing.isRound)
      await step('tap', `A tap on “${thing.name}”`)
      // The page may have moved meanwhile.
      await tap(tab, (await inPage(tab, findNamed, names, not, TAKES_AWAY.source).catch(() => null)) ?? thing)
      await pause(250)
      await inPage(tab, hideRing).catch(() => {})
      return thing.name
    },
    async ends() {
      await pause(600)
      await tab.ask('Page.stopScreencast')
      take.length = now()
      return take
    },
  }
}
/** @typedef {Awaited<ReturnType<typeof guide>>} Guide */
