import { spawn } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'
import { stripVTControlCharacters } from 'node:util'
import { inPage } from './browser.js'
import { gapsIn } from './gaps.js'
import { seesHelp } from './help.js'
import { eventually, orStopped } from './eventually.js'
import { openHouse, PROJECT } from './house.js'
import { findStep } from './look.js'
import { ALL, hasSteps, isDrawnIn, MORE, notThere } from './more-flows.js'
import { play, tap } from './play.js'
import { openSite } from './site.js'
import { codeOf } from './tour/addresses.js'
import { tour } from './tour/tour.js'
/** @import { Browser, Tab } from './browser.js' */
/** @import { Helplines } from './house.js' */
/** @import { Flow } from './flows.js' */
/** @import { Asked } from './gaps.js' */
/** @import { Take } from './play.js' */
/** @import { Toured } from './tour/tour.js' */
/** @typedef {{ id: string, stoppedAt: number | null, steps: { n: number, name: string, says: string }[], help?: string }} PlayedFlow */

const OPENS_MS = 600
const STORY_WITHIN_MS = 30_000

/**
 * Builds a design and plays its flows with the backend in rehearsal, one after the other.
 *
 * @param {{ id: string, name: string, folder: string }} design
 * @param {{
 *   browser: Browser, voice: string, work: string, note: (text: string) => Promise<void>, flows?: Flow[],
 *   project?: string, pace?: number, waits?: number, until?: number, moreUntil?: number, stop?: AbortSignal,
 *   onTake?: (take: Take, flow: PlayedFlow) => Promise<void>, onTour?: (take: Take, part: Toured) => Promise<void>,
 * }} tools `work` is a folder for what is only needed meanwhile, and `onTake` makes the film. After `until` no other
 * flow begins, after `moreUntil` none that a design needn't have, and `stop` ends the one that is being played. With
 * `onTour` there is a tour of the pages that the flows didn't get to
 */
export async function playDesign(
  design,
  {
    browser,
    voice,
    work,
    note,
    flows: all = ALL,
    project = PROJECT,
    until = Infinity,
    moreUntil = until,
    stop,
    onTake,
    onTour,
    ...how
  },
) {
  /** @type {Asked[]} */
  const requests = []
  let [flow, step] = ['', 0]
  const site = await openSite((request) => void requests.push({ ...request, flow, step }))
  /** @type {PlayedFlow[]} */
  const flows = []
  /** @type {Toured[]} */
  const toured = []
  /** Then a page that is missing may still be there. */
  let isCut = onTour !== undefined
  /** What the flows have shown. @type {Set<string>} */
  const been = new Set()
  /** @type {Take['marks']} */
  const marks = []
  /** @type {Awaited<ReturnType<typeof openHouse>> | undefined} */
  let house
  // Before that, nothing could be played at all, and that says something about the backend these are built with.
  let [isOpen, error] = [false, '']
  try {
    const built = await build(project, resolve(project, design.folder), join(work, design.id))
    site.show(built)
    const code = await codeOf(built)
    house = await openHouse(site.origin, voice, project)
    site.connect(house.port)
    isOpen = true
    const home = house
    const phoneOf = async (/** @type {string} */ whose = '') => {
      const phone = await browser.newPhone()
      if (whose !== '') await signIn(phone, site.origin, await home.sessionOf(whose))
      return phone
    }
    let link = null
    for (const one of all) {
      const more = MORE.find(({ id }) => id === one.id)
      if (more ? !isDrawnIn(code, more) : !hasSteps(code)) {
        flows.push(notThere(more ?? one))
        continue
      }
      if (Date.now() > (more ? moreUntil : until) || stop?.aborted) {
        await note(`${design.id}-${one.id}: the time was up`)
        continue
      }
      flow = one.id
      if (one.id === 'answer') link ??= await house.asked()
      if (one.id === 'listen') await needsStory(house, requests)
      if (more && !(await isReady(house, one, (text) => note(`${design.id}-${text}`)))) continue
      const tab = await phoneOf(more?.as ?? (['listen', 'help'].includes(one.id) ? 'Arjun' : ''))
      const url = one.id === 'answer' && link ? link : `${site.origin}/`
      const playing = play(tab, one, {
        ...{ ...how, url, folder: work, newPhone: phoneOf },
        onStep: (n) => void (step = n),
      })
      const take = await orStopped(playing, stop)
      if (take === null) {
        await note(`${design.id}-${one.id}: the time was up`)
        continue
      }
      if (one.id === 'ask') link = take.link ?? link
      const help = one.id === 'help' && (await helpOn(tab, take, house.helplines))
      await tab.close()
      marks.push(...take.marks)
      if (take.steps.some(({ n }) => n !== take.stoppedAt)) for (const page of take.pages) been.add(page)
      const steps = take.steps.map(({ n, name, says }) => ({ n, name, says }))
      const played = { id: one.id, stoppedAt: take.stoppedAt, steps, ...(help && { help }) }
      flows.push(played)
      await onTake?.(take, played)
      for (const error of take.errors) await note(`${design.id}-${one.id}, the page: ${error}`)
    }
    if (onTour) {
      isCut = await tour({
        ...{
          code,
          link,
          origin: site.origin,
          folder: work,
          pace: how.pace ?? 1,
          flows,
          been,
          requests,
          house,
          phoneOf,
          stop,
        },
        isOver: () => Date.now() > moreUntil || stop?.aborted === true,
        at: (part, n) => void ([flow, step] = [part, n]),
        async onPart(take, part) {
          toured.push(part)
          await onTour(take, part)
        },
        note: (text) => note(`${design.id}-${text}`),
      })
    }
  } catch (thrown) {
    const { message, stack } = /** @type {Error} */ (thrown)
    if (!isOpen) error = firstTrouble(message)
    await note(`${design.id}: ${stack}`)
  }
  for (const { method, path, status, ...where } of requests) {
    if (status >= 400 || status === 0) {
      await note(`${design.id}-${where.flow}, step ${where.step}: ${method} ${path} answered ${status}`)
    }
  }
  if (house) await note(`${design.id}, the backend said:\n${house.said()}`)
  await house?.close()
  site.close()
  return {
    id: design.id,
    flows,
    tour: toured,
    pages: [...been],
    isCut,
    error,
    gaps: gapsIn({ requests, marks, isKnown: house?.isKnown ?? (() => true) }),
  }
}

/**
 * Whether everybody could come in that a story needs. A backend from before it can't do that, and the others go on.
 *
 * @param {Awaited<ReturnType<typeof openHouse>>} house
 * @param {Flow} story
 * @param {(text: string) => Promise<void>} note
 */
async function isReady(house, { id }, note) {
  try {
    await house.comesFirst(id)
    return true
  } catch (error) {
    await note(`${id} couldn’t begin: ${/** @type {Error} */ (error).stack}`)
    return false
  }
}

/**
 * What help the last step shows. When it can't be seen, or lacks a line, the flow ends there.
 *
 * @param {Tab} tab
 * @param {Take} take
 * @param {Helplines} lines
 * @returns {Promise<string | null>}
 */
async function helpOn(tab, take, lines) {
  if (take.stoppedAt !== null) return null
  const help = await showsHelp(tab, lines)
  if (help === null) take.stoppedAt = take.steps.at(-1)?.n ?? 1
  return help
}

/** The first ones at once, and the others after a tap on `help.more`. @param {Tab} tab @param {Helplines} lines */
export async function showsHelp(tab, { first, all }) {
  const atOnce = await inPage(tab, seesHelp, first)
  if (atOnce !== 'lines' || (await inPage(tab, seesHelp, all)) === 'lines') return atOnce
  const more = await inPage(tab, findStep, ['help.more'])
  if (!more) return null
  await tap(tab, more)
  await sleep(OPENS_MS)
  return inPage(tab, seesHelp, all)
}

/**
 * There has to be a story to listen to. When Appa has told his in the flow before, it may still be looked at, and his
 * next link wouldn't open any more.
 *
 * @param {Pick<Awaited<ReturnType<typeof openHouse>>, 'hasNews' | 'asked' | 'answered'>} house
 * @param {Pick<Asked, 'method' | 'path' | 'status'>[]} requests
 */
export async function needsStory(house, requests) {
  const isAnswer = (/** @type {typeof requests[0]} */ { method, path, status }) =>
    method === 'PUT' && path.startsWith('/v1/question/answer') && status >= 200 && status < 300
  if (requests.some(isAnswer)) await eventually(STORY_WITHIN_MS, house.hasNews)
  else if (!(await house.hasNews())) await house.answered(await house.asked())
}

/** What is only said around the one line that says what is wrong. */
const AROUND = /^(?:$|It can’t be built|The backend didn’t start|\W*Build failed|error during build|at )/

/** The line that says what is wrong, out of all that was said. @param {string} said */
export function firstTrouble(said) {
  // Vite colours what it says.
  const lines = stripVTControlCharacters(said)
    .split('\n')
    .map((line) => line.trim())
  const line = lines.find((one) => !AROUND.test(one)) ?? 'It didn’t start'
  return line.replaceAll(/(?:\.\.\/)*main-beside-\w+\//g, '').slice(0, 300)
}

/** @param {Tab} tab @param {string} url @param {[string, string][]} cookies */
async function signIn({ ask }, url, cookies) {
  for (const [name, value] of cookies) {
    await ask('Network.setCookie', { url, name, value, path: '/', secure: true, httpOnly: true, sameSite: 'Lax' })
  }
}

/** @param {string} project @param {string} folder @param {string} to @returns {Promise<string>} */
async function build(project, folder, to) {
  await stat(join(folder, 'index.html'))
  const vite = join(project, 'node_modules/vite/bin/vite.js')
  const child = spawn(process.execPath, [vite, 'build', folder, '--outDir', to, '--emptyOutDir', '--logLevel', 'warn'])
  let said = ''
  for (const from of [child.stdout, child.stderr]) from.on('data', (some) => (said += String(some)))
  const code = await new Promise((done) => child.once('exit', done))
  if (code !== 0) throw new Error(`It can’t be built:\n${said}`)
  return to
}
