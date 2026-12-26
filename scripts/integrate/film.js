import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { openBrowser } from './browser.js'
import { cut, ffmpeg, joinFilms } from './cut.js'
import { designCalled } from './designs.js'
import { FLOWS } from './flows.js'
import { PROJECT } from './house.js'
import { playDesign } from './play-design.js'
import { together, toVtt } from './subtitles.js'
/** @import { Browser } from './browser.js' */

const ERRORS_MAX = 100_000
/** No flow begins after this, so that the workflow has time to keep what there is. */
const BEGINS_WITHIN_MS = 5 * 60_000

/** @param {string} text */
const print = (text) => void process.stdout.write(`${text}\n`)

/**
 * @param {{ id: string, name: string, folder: string }[]} designs
 * @param {string} out
 */
export async function film(designs, out) {
  await rm(out, { recursive: true, force: true })
  await mkdir(out, { recursive: true })
  const work = await mkdtemp(join(tmpdir(), 'anvaya-film-'))
  const until = Date.now() + BEGINS_WITHIN_MS
  let written = 0
  const note = async (/** @type {string} */ text) => {
    const line = `${text.slice(0, ERRORS_MAX - written)}\n`
    written += line.length
    if (written < ERRORS_MAX) await appendFile(join(out, 'errors.txt'), line)
  }
  const done = /** @type {object[]} */ ([])
  const save = () => writeFile(join(out, 'result.json'), JSON.stringify({ version: 1, designs: done }, null, 2))
  /** @type {Browser | undefined} */
  let browser
  try {
    const voice = join(work, 'voice.wav')
    const story = join(PROJECT, 'tests/recorded/tooth-story.webm')
    await ffmpeg('-i', story, '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', '-bitexact', voice)
    browser = await openBrowser(voice)
    for (const design of designs) {
      const films = /** @type {Awaited<ReturnType<typeof cut>>[]} */ ([])
      const make = async (/** @type {import('./play.js').Take} */ take) => {
        const name = `${design.id}-${take.id}`
        const tab = await /** @type {Browser} */ (browser).newPhone()
        const made = await cut(take, { tab, design: design.name, folder: work, out, name })
        await tab.close()
        await writeFile(join(out, `${name}.vtt`), toVtt(made.lines))
        // Where nothing was there yet, there is nothing to see in the whole film either.
        const isApart = FLOWS.some(({ id, apart }) => id === take.id && apart)
        if (!isApart && take.steps.some(({ n }) => n !== take.stoppedAt)) films.push(made)
        print(`${name}: ${take.stoppedAt === null ? 'played to the end' : `stopped at step ${take.stoppedAt}`}`)
      }
      // One after the other, while the next is played already.
      let making = Promise.resolve()
      const onTake = async (/** @type {import('./play.js').Take} */ take) => {
        making = making.then(() => make(take))
        making.catch(() => {})
      }
      done.push(await playDesign(design, { browser, voice, work, note, onTake, until }))
      await making
      if (films.length > 0) {
        const all = films.map(({ film }) => film)
        await joinFilms(all, work, join(out, `${design.id}-whole.mp4`))
        await writeFile(join(out, `${design.id}-whole.vtt`), toVtt(together(films)))
      }
      // After each, so that running out of time loses only the last.
      await save()
    }
  } catch (error) {
    await note(/** @type {Error} */ (error).stack ?? 'Something went wrong')
    await save()
  } finally {
    await browser?.close()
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
  await film(all, resolve(out))
}
