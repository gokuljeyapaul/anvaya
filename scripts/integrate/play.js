import { writeFile } from 'node:fs/promises'
import { Buffer } from 'node:buffer'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { inPage } from './browser.js'
import { routeOf } from './gaps.js'
import { findMarks, findStep, hideRing, showRing } from './look.js'
import { readingTime } from './subtitles.js'
/** @import { Tab } from './browser.js' */
/** @import { Flow } from './flows.js' */

export const PHONE = { width: 390, height: 844, scale: 1.5 }
const WAITS_MS = 12_000
const LOOKS_EVERY_MS = 100
/** A wait longer than this is cut out of the film. */
const LONG_MS = 1200
const TYPES_MS = 45
const SETTLES_MS = 500

/**
 * What happened, with times in milliseconds since the beginning.
 *
 * @typedef {{ n: number, name: string, says: string, at: number, still: number, trouble?: string }} Played
 * @typedef {{ at: number, file: string }} Frame
 * @typedef {{
 *   id: string, title: string, on: string, stoppedAt: number | null, steps: Played[], frames: Frame[],
 *   waits: { from: number, to: number }[], length: number, marks: { words: string, flow: string, step: number }[],
 *   errors: string[], link: string | null, pages: Set<string>,
 * }} Take
 */

/**
 * Plays one flow on a phone, as far as its steps are there, and films it.
 *
 * @param {Tab} tab
 * @param {Flow} flow
 * @param {{ url: string, folder: string, newPhone?: (whose?: string) => Promise<Tab>, pace?: number, waits?: number, onStep?: (n: number) => void }} how `pace` 0 is
 * without any pause, for tests
 * @returns {Promise<Take>}
 */
export async function play(
  tab,
  flow,
  { url, folder, newPhone, pace = 1, waits: patience = WAITS_MS, onStep = () => {} },
) {
  const { id, title, on, steps } = flow
  const begun = Date.now()
  const now = () => Date.now() - begun
  const pause = (/** @type {number} */ ms) => sleep(ms * pace)
  /** @type {Take} */
  const take = {
    ...{
      id,
      title,
      on,
      stoppedAt: null,
      steps: [],
      frames: [],
      waits: [],
      length: 0,
      marks: [],
      errors: [],
      link: null,
      pages: new Set(),
    },
  }
  /** @type {Tab[]} */
  const others = []
  await prepare(tab, take, folder, begun)
  await startFilming(tab)
  onStep(1)
  await tab.ask('Page.navigate', { url })

  for (const [i, step] of steps.entries()) {
    // By what is seen, so that the film has no numbers missing.
    const n = take.steps.length + 1
    onStep(n)
    const from = now()
    if ((step.elsewhere || step.whose) && newPhone) {
      await tab.ask('Page.stopScreencast')
      tab = await newPhone(step.whose)
      others.push(tab)
      await prepare(tab, take, folder, begun)
      if (step.elsewhere && !take.link)
        take.errors.push('No address that this site can open was found, so the other phone began at home')
      await tab.ask('Page.navigate', { url: (step.elsewhere && take.link) || url })
      await startFilming(tab)
    }
    // Something that may be missing is only waited for until something after it is there.
    const until = step.optional ? steps.findIndex((other, at) => at > i && !other.optional) : i
    const names = steps.slice(i, until + 1).map(({ name }) => name)
    const found = await waitFor(tab, names, step.named, patience, pace)
    // How the first page comes is of no interest, however short it is.
    if (n === 1) take.waits = [{ from: 0, to: now() }]
    else if (now() - from > LONG_MS) take.waits.push({ from: from + LONG_MS / 2, to: now() })
    if (found && found.name !== step.name) continue
    const { name, says } = found ? step : (steps[until] ?? step)
    const played = { n, name, says, at: now(), still: now() }
    take.steps.push(played)
    if (!found) {
      take.stoppedAt = n
      await mark(tab, take, n)
      await pause(readingTime(says))
      played.still = now()
      break
    }
    await inPage(tab, showRing, found.isRound)
    const reads = readingTime(step.says)
    await pause(reads * 0.5)
    await mark(tab, take, n)
    if (step.does === 'write' && found.isField) await write(tab, found, step.words ?? '', pace)
    played.still = now()
    if (step.does === 'see') take.link ??= linkIn(found.says, new URL(url).origin)
    else await tap(tab, (await inPage(tab, findStep, [step.name], step.named).catch(() => null)) ?? found)
    await pause(250)
    await inPage(tab, hideRing).catch(() => {})
    await sleep(step.stays ?? 0)
    await pause(reads * 0.5 + SETTLES_MS)
  }
  await tab.ask('Page.stopScreencast')
  take.length = now()
  for (const one of others) await one.close()
  return take
}

/** @param {Tab} tab @param {Take} take @param {string} folder @param {number} begun */
export async function prepare({ ask, on }, take, folder, begun) {
  const { width, height, scale } = PHONE
  await ask('Page.enable')
  await ask('Runtime.enable')
  await ask('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: true })
  const note = (/** @type {unknown} */ what) => void take.errors.push(String(what).slice(0, 2000))
  on('Runtime.exceptionThrown', ({ exceptionDetails: { exception, text } }) => note(exception?.description ?? text))
  on('Runtime.consoleAPICalled', ({ type, args }) => {
    if (type === 'error') note(args.map((/** @type {any} */ one) => one.value ?? one.description).join(' '))
  })
  // Each page that was seen, so that the tour needn't go there again.
  const been = (/** @type {string} */ address) => void take.pages.add(routeOf(new URL(address).pathname))
  on('Page.navigatedWithinDocument', ({ url }) => been(url))
  on('Page.frameNavigated', ({ frame }) => {
    if (!frame.parentId && frame.url.startsWith('http')) been(frame.url)
  })
  on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    void ask('Page.screencastFrameAck', { sessionId }).catch(() => {})
    const file = join(folder, `${take.id}-frame-${String(take.frames.length).padStart(5, '0')}.jpg`)
    take.frames.push({ at: Math.max(0, metadata.timestamp * 1000 - begun), file })
    void writeFile(file, Buffer.from(data, 'base64'))
  })
}

/** For a moment while the first page comes, Chrome can't. @param {Tab} tab */
export async function startFilming({ ask }) {
  const [maxWidth, maxHeight] = [PHONE.width * PHONE.scale, PHONE.height * PHONE.scale]
  for (let left = 30; ; left -= 1) {
    try {
      return await ask('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth, maxHeight })
    } catch (error) {
      if (left === 0) throw error
      await sleep(LOOKS_EVERY_MS)
    }
  }
}

/** @param {Tab} tab @param {string[]} names @param {string | undefined} named @param {number} patience @param {number} pace */
async function waitFor(tab, names, named, patience, pace) {
  for (const end = Date.now() + patience; ; await sleep(LOOKS_EVERY_MS)) {
    // While a page is changing into the next one, nothing can be asked of it.
    const found = await inPage(tab, findStep, names, named).catch(() => null)
    if (!found && Date.now() < end) continue
    if (!found) return null
    // A page that has just come may still move.
    await sleep(LOOKS_EVERY_MS + SETTLES_MS * pace)
    const again = await inPage(tab, findStep, names, named).catch(() => null)
    if (Date.now() > end || (again && isSame(found, again))) return again ?? found
  }
}

/** @param {any} one @param {any} other */
const isSame = (one, other) => one.name === other.name && one.x === other.x && one.y === other.y

/** @param {Tab} tab @param {Take} take @param {number} step */
async function mark(tab, take, step) {
  const all = await inPage(tab, findMarks).catch(() => [])
  for (const words of all) take.marks.push({ words, flow: take.id, step })
}

/** As a finger would, so whatever lies on top of it gets the tap. @param {Tab} tab @param {any} found */
export async function tap({ ask }, { x, y, width, height }) {
  const at = { x: x + width / 2, y: y + height / 2, button: 'left', clickCount: 1 }
  await ask('Input.dispatchMouseEvent', { type: 'mousePressed', ...at })
  await sleep(60)
  await ask('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at })
}

/** @param {Tab} tab @param {any} found @param {string} words @param {number} pace */
export async function write(tab, found, words, pace) {
  await tap(tab, found)
  for (const letter of words) {
    await tab.ask('Input.insertText', { text: letter })
    await sleep(TYPES_MS * pace)
  }
  // Until the last letter is seen.
  await sleep(300 * pace)
}

/** An address of this site that opens something, and no other. @param {string} says @param {string} origin */
function linkIn(says, origin) {
  const link = /https?:\/\/[^\s"'<>]+\/(?:answer|join)#[\w.-]+/.exec(says)?.[0]
  return link?.startsWith(`${origin}/`) ? link : null
}
