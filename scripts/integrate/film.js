import { appendFile, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { isBackendChanged, mainBeside } from './beside.js'
import { compare } from './both.js'
import { openBrowser } from './browser.js'
import { cut, ffmpeg, joinFilms } from './cut.js'
import { designCalled } from './designs.js'
import { FLOWS } from './flows.js'
import { PROJECT } from './house.js'
import { isMore, moreUntil, placeInFilm } from './more-flows.js'
import { playDesign } from './play-design.js'
import { together, toVtt } from './subtitles.js'
import { isNeeded, PARTS } from './tour/parts.js'
/** @import { Browser } from './browser.js' */
/** @typedef {Awaited<ReturnType<typeof cut>>} Made */
/** @import { PlayedFlow } from './play-design.js' */
/** @import { Toured } from './tour/tour.js' */

const ERRORS_MAX = 100_000
/**
 * No flow begins after this, so that the workflow has time to keep what there is. Those that every design has take about
 * four minutes, and the four in more-flows.js five.
 */
export const BEGINS_WITHIN_MS = 8 * 60_000

const QUICK_WITHIN_MS = 2 * 60_000
const QUICK_ENDS_MS = 2.5 * 60_000
/** With two backends, both are played quickly before the film. */
export const BOTH_TAKES_MS = 90_000
/** And the one that is being played then is given up after this. Cutting what there is can take minutes more. */
export const ENDS_AFTER_MS = 60_000
/** For the title, when the film shows the backend of the pull request. @type {Record<string, string>} */
const UNAPPROVED = {
  needed: 'Needs a backend change that isn’t approved yet',
  neither: 'With a backend change that isn’t approved yet',
}

/** @param {string} text */
const print = (text) => void process.stdout.write(`${text}\n`)

/**
 * The same screens with both backends, at the same time and without a film. Each has a database of its own.
 *
 * @param {{ id: string, name: string, folder: string }} design
 * @param {{ voice: string, work: string, note: (text: string) => Promise<void>, until: number, stop: AbortSignal }} tools
 * @param {string} beside where our screens are with main's backend
 */
async function playBoth(design, { voice, work, note, until: latest, stop: end }, beside) {
  const until = Math.min(Date.now() + QUICK_WITHIN_MS, latest)
  const stop = AbortSignal.any([AbortSignal.timeout(QUICK_ENDS_MS), end])
  const quick = async (/** @type {string} */ whose, /** @type {string} */ project) => {
    const browser = await openBrowser(voice)
    const own = join(work, whose)
    await mkdir(own, { recursive: true })
    const says = (/** @type {string} */ text) => note(`With ${whose}: ${text}`)
    const { flows, gaps, error } = await playDesign(design, {
      browser,
      voice,
      work: own,
      project,
      until,
      stop,
      note: says,
      pace: 0,
    }).finally(() => browser.close())
    return { flows, gaps, error }
  }
  const [main, own] = await Promise.all([quick('main’s backend', beside), quick('its own backend', PROJECT)])
  return { main, own }
}

/**
 * The whole film of what there is so far. It is written after each, so that being ended loses only what isn't cut yet.
 *
 * @param {Made[]} films
 * @param {string} folder for what is only needed meanwhile
 * @param {string} to without the ending
 */
export async function writeWhole(films, folder, to) {
  const whole = join(folder, 'whole.mp4')
  const all = films.map(({ film }) => film)
  await joinFilms(all, folder, whole)
  await copyFile(whole, `${to}.mp4`)
  await writeFile(`${to}.vtt`, toVtt(together(films)))
}

/**
 * @param {{ id: string, name: string, folder: string }[]} designs
 * @param {string} out
 * @param {string} [against] the commit of main, to play with its backend too when ours is another one
 */
export async function film(designs, out, against = '') {
  await rm(out, { recursive: true, force: true })
  await mkdir(out, { recursive: true })
  const work = await mkdtemp(join(tmpdir(), 'anvaya-film-'))
  let until = Date.now() + BEGINS_WITHIN_MS
  let written = 0
  const note = async (/** @type {string} */ text) => {
    // The comment says that the run says why.
    if (text.endsWith('the time was up')) print(text)
    const line = `${text.slice(0, ERRORS_MAX - written)}\n`
    written += line.length
    if (written < ERRORS_MAX) await appendFile(join(out, 'errors.txt'), line)
  }
  const taken = (process.env.TAKEN ?? '').split(' ').filter(Boolean)
  const done = /** @type {object[]} */ ([])
  /** @param {object} [begun] a design that is still being played */
  const save = (begun) => {
    const designs = begun ? [...done, begun] : done
    return writeFile(join(out, 'result.json'), JSON.stringify({ version: 1, designs, taken }, null, 2))
  }
  /** @type {Browser | undefined} */
  let browser
  /** @type {Awaited<ReturnType<typeof mainBeside>> | null} */
  let beside = null
  try {
    const voice = join(work, 'voice.wav')
    const story = join(PROJECT, 'tests/recorded/tooth-story.webm')
    await ffmpeg('-i', story, '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', '-bitexact', voice)
    if (against !== '' && (await isBackendChanged(against))) {
      beside = await mainBeside(against)
      until += BOTH_TAKES_MS
    }
    const stop = AbortSignal.timeout(until + ENDS_AFTER_MS - Date.now())
    browser = await openBrowser(voice)
    for (const [i, design] of designs.entries()) {
      if (Date.now() > until) {
        await note(`${design.id}: the time was up`)
        continue
      }
      const both = beside && (await playBoth(design, { voice, work, note, until, stop }, beside.folder))
      const { verdict, filmWith } = both ? compare(both.main, both.own) : { verdict: '', filmWith: 'own' }
      const project = beside && filmWith === 'main' ? beside.folder : PROJECT
      const films = /** @type {(Made & { place: number })[]} */ ([])
      const make = async (/** @type {import('./play.js').Take} */ take) => {
        // Nobody is shown half a story that this design needn't have.
        if (isMore(take.id) && take.stoppedAt !== null) return
        const name = `${design.id}-${take.id}`
        const tab = await /** @type {Browser} */ (browser).newPhone()
        const made = await cut(take, {
          ...{ tab, design: design.name, note: UNAPPROVED[verdict] ?? '' },
          ...{ folder: work, out, name },
        })
        await tab.close()
        await writeFile(join(out, `${name}.vtt`), toVtt(made.lines))
        // Where nothing was there yet, there is nothing to see in the whole film either.
        const isTour = PARTS.some(({ id }) => id === take.id)
        const isApart = isTour ? !isNeeded(flows) : FLOWS.some(({ id, apart }) => id === take.id && apart)
        if (!isApart && take.steps.some(({ n }) => n !== take.stoppedAt)) {
          films.push({ ...made, place: placeInFilm(take.id) })
          films.sort((one, other) => one.place - other.place)
          await writeWhole(films, work, join(out, `${design.id}-whole`))
        }
        print(`${name}: ${take.stoppedAt === null ? 'played to the end' : `stopped at step ${take.stoppedAt}`}`)
      }
      // One after the other, while the next is played already.
      let making = Promise.resolve()
      const flows = /** @type {PlayedFlow[]} */ ([])
      const tour = /** @type {Toured[]} */ ([])
      const keep = async (/** @type {import('./play.js').Take} */ take) => {
        // Were this to be ended from outside, what there is would still be told.
        await save({ id: design.id, flows, tour, isCut: true, gaps: [], ...(both && { both }) })
        // One that can't be made is no reason to lose the others.
        making = making
          .then(() => make(take))
          .catch((/** @type {Error} */ error) => note(`${design.id}-${take.id}: ${error.stack}`))
      }
      const onTake = (/** @type {import('./play.js').Take} */ take, /** @type {PlayedFlow} */ flow) => {
        flows.push(flow)
        return keep(take)
      }
      const onTour = (/** @type {import('./play.js').Take} */ take, /** @type {Toured} */ part) => {
        tour.push(part)
        return keep(take)
      }
      const played = await playDesign(design, {
        ...{ browser, voice, work, project, note, onTake, ...(process.env.TOUR !== 'no' && { onTour }), until, stop },
        moreUntil: moreUntil(until, designs.length - 1 - i),
      })
      done.push({ ...played, ...(both && { both }) })
      // Before the last are cut, which can take long.
      await save()
      await making
    }
  } catch (error) {
    await note(/** @type {Error} */ (error).stack ?? 'Something went wrong')
    await save()
  } finally {
    await browser?.close()
    await beside?.remove()
    await rm(work, { recursive: true, force: true })
  }
  return done
}

if (import.meta.filename === resolve(process.argv[1] ?? '')) {
  // A design of our own, or a folder to try something with: --folder tests/support/small-design
  const [out = 'film', option, folder] = process.argv.slice(2)
  const names = (process.env.DESIGNS ?? '').split(' ').filter((name) => name !== '')
  const wanted = names.flatMap((name) => designCalled(name) ?? [])
  const all = option === '--folder' && folder ? [{ id: 'grey', name: 'Tried out', folder }] : wanted
  await film(all, resolve(out), process.env.AGAINST)
}
