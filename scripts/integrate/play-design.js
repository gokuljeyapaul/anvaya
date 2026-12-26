import { spawn } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { stripVTControlCharacters } from 'node:util'
import { inPage } from './browser.js'
import { FLOWS } from './flows.js'
import { gapsIn } from './gaps.js'
import { seesHelp } from './help.js'
import { eventually, openHouse, PROJECT } from './house.js'
import { play } from './play.js'
import { openSite } from './site.js'
/** @import { Browser } from './browser.js' */
/** @import { Flow } from './flows.js' */
/** @import { Asked } from './gaps.js' */
/** @import { Take } from './play.js' */

const STORY_WITHIN_MS = 30_000

/**
 * Builds a design and plays its flows with the backend in rehearsal, one after the other.
 *
 * @param {{ id: string, name: string, folder: string }} design
 * @param {{
 *   browser: Browser, voice: string, work: string, note: (text: string) => Promise<void>, flows?: Flow[],
 *   project?: string, pace?: number, waits?: number, until?: number, onTake?: (take: Take) => Promise<void>,
 * }} tools `work` is a folder for what is only needed meanwhile, `onTake` makes the film, and
 * after `until` no other flow begins
 */
export async function playDesign(
  design,
  { browser, voice, work, note, flows: all = FLOWS, project = PROJECT, until = Infinity, onTake, ...how },
) {
  /** @type {Asked[]} */
  const requests = []
  let [flow, step] = ['', 0]
  const site = await openSite((request) => void requests.push({ ...request, flow, step }))
  /** @type {{ id: string, stoppedAt: number | null, steps: { n: number, name: string, says: string }[], help?: string }[]} */
  const flows = []
  /** @type {Take['marks']} */
  const marks = []
  /** @type {Awaited<ReturnType<typeof openHouse>> | undefined} */
  let house
  // Before that, nothing could be played at all, and that says something about the backend these are built with.
  let [isOpen, error] = [false, '']
  try {
    site.show(await build(project, resolve(project, design.folder), join(work, design.id)))
    house = await openHouse(site.origin, voice, project)
    site.connect(house.port)
    isOpen = true
    let link = null
    for (const one of all) {
      if (Date.now() > until) {
        await note(`${design.id}-${one.id}: the time was up`)
        continue
      }
      flow = one.id
      if (one.id === 'answer') link ??= await house.asked()
      if (one.id === 'listen') await needsStory(house, requests)
      const tab = await browser.newPhone()
      if (one.id === 'listen' || one.id === 'help') await signIn(tab, site.origin, house.session())
      const url = one.id === 'answer' && link ? link : `${site.origin}/`
      const take = await play(tab, one, {
        ...{ ...how, url, folder: work, newPhone: browser.newPhone },
        onStep: (n) => void (step = n),
      })
      if (one.id === 'ask') link = take.link ?? link
      const help = one.id === 'help' && (await helpOn(tab, take, house.helplines))
      await tab.close()
      await onTake?.(take)
      marks.push(...take.marks)
      const steps = take.steps.map(({ n, name, says }) => ({ n, name, says }))
      flows.push({ id: one.id, stoppedAt: take.stoppedAt, steps, ...(help && { help }) })
      for (const error of take.errors) await note(`${design.id}-${one.id}, the page: ${error}`)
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
  return { id: design.id, flows, error, gaps: gapsIn({ requests, marks, isKnown: house?.isKnown ?? (() => true) }) }
}

/**
 * What help the last step shows. When it can't be seen, or lacks a line, the flow ends there.
 *
 * @param {import('./browser.js').Tab} tab
 * @param {Take} take
 * @param {string[]} lines
 * @returns {Promise<string | null>}
 */
async function helpOn(tab, take, lines) {
  if (take.stoppedAt !== null) return null
  const help = await inPage(tab, seesHelp, lines)
  if (help === null) take.stoppedAt = take.steps.at(-1)?.n ?? 1
  return help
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

/** The line that says what is wrong, out of all that was said. @param {string} said */
function firstTrouble(said) {
  // Vite colours what it says.
  const lines = stripVTControlCharacters(said)
    .split('\n')
    .map((line) => line.trim())
  return (
    lines.find(
      (line) =>
        /error|not exported|can.t|could not|failed to/i.test(line) &&
        !/^(?:It can’t|The backend didn’t|error during build)/.test(line),
    ) ??
    lines[0] ??
    ''
  ).slice(0, 300)
}

/** @param {import('./browser.js').Tab} tab @param {string} url @param {[string, string][]} cookies */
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
