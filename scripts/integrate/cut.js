import { spawn } from 'node:child_process'
import { copyFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { openStage, STAGE } from './stage.js'
import { withoutWaits } from './subtitles.js'
/** @import { Take, Frame } from './play.js' */
/** @import { Tab } from './browser.js' */

const CARD_MS = 2600
const FADE_MS = 80
const FADES = [0.25, 0.5, 0.75]
const END_MS = 900
const A_FRAME_MS = 40
const A_STILL_S = 2

/**
 * @param {string[]} given never a line for a shell, so nothing in it can mean more
 * @returns {Promise<void>}
 */
export const ffmpeg = (...given) =>
  new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...given])
    let said = ''
    child.stderr.on('data', (some) => (said += String(some)))
    child.once('error', reject)
    child.once('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg: ${said.slice(0, 2000)}`))))
  })

/**
 * Makes the film, a picture of each step and a short GIF out of what was played.
 *
 * @param {Take} take
 * @param {{ tab: Tab, design: string, note?: string, folder: string, out: string, name: string }} where `folder` is for what is only
 * needed meanwhile, and `name` begins every file
 */
export async function cut(take, { tab, design, note = '', folder, out, name }) {
  const { frames, scenes, steps, lines, length } = arrange(take)
  const draw = await openStage(tab, { design, title: take.title, on: take.on, note })
  const pictures = []
  for (const [i, { at, ...scene }] of scenes.entries()) {
    const file = join(folder, `${name}-stage-${String(i).padStart(4, '0')}.png`)
    await draw(scene, file)
    pictures.push({ at, file })
  }
  const lists = [join(folder, `${name}-frames.txt`), join(folder, `${name}-stage.txt`)]
  await writeFile(lists[0] ?? '', listOf(frames, length))
  await writeFile(lists[1] ?? '', listOf(pictures, length))

  const film = join(out, `${name}.mp4`)
  const { phone, width, height } = STAGE
  const picture = [
    `[0:v]fps=25,scale=${phone.width}:${phone.height},setsar=1,format=gbrp,pad=${width}:${height}:${phone.x}:${phone.y}:color=0xf3efe8[phone]`,
    '[1:v]fps=25,format=rgba,setsar=1[stage]',
    `[phone][stage]overlay=0:0:format=gbrp,fade=t=out:st=${(length - END_MS / 2) / 1000}:d=${END_MS / 2000}:color=0xf3efe8,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[film]`,
  ].join(';')
  const inputs = lists.flatMap((list) => ['-f', 'concat', '-safe', '0', '-i', list])
  await ffmpeg(
    ...inputs,
    ...['-filter_complex', picture, '-map', '[film]', '-t', String(length / 1000)],
    ...[
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '24',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-threads',
      '2',
      '-movflags',
      '+faststart',
      film,
    ],
  )

  const stills = []
  for (const { n, still } of steps) {
    const file = join(out, `${name}-${String(n).padStart(2, '0')}.jpg`)
    await ffmpeg('-ss', String(still / 1000), '-i', film, '-frames:v', '1', '-q:v', '4', file)
    stills.push({ at: stills.length * A_STILL_S * 1000, file })
  }
  const list = join(folder, `${name}-stills.txt`)
  await writeFile(list, listOf(stills, stills.length * A_STILL_S * 1000))
  const small =
    'fps=1,scale=300:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none'
  await ffmpeg('-f', 'concat', '-safe', '0', '-i', list, '-vf', small, '-loop', '0', join(out, `${name}.gif`))
  return { film, lines: [titleLine({ ...take, note }), ...lines], length }
}

/** What is read out for the card. @param {{ title: string, on: string, note?: string }} card */
export const titleLine = ({ title, on, note = '' }) => ({
  n: 0,
  says: [title, on, note].filter(Boolean).join('. '),
  from: 0,
  to: CARD_MS,
})

/**
 * When everything is seen: first the card with the title, then the phone, with the long waits left out.
 *
 * @param {Take} take
 */
export function arrange({ steps, frames, waits, stoppedAt, length: played }) {
  const cutOut = withoutWaits(waits)
  const at = (/** @type {number} */ moment) => Math.round(CARD_MS + cutOut(moment))
  const end = at(played) + END_MS
  const none = { n: 0, says: '', trouble: '', words: 0 }
  const scenes = [{ at: 0, ...none, card: 1 }]
  for (const [i, card] of [...FADES].reverse().entries())
    scenes.push({ at: CARD_MS - 400 + i * FADE_MS, ...none, card })
  scenes.push({ at: CARD_MS - 400 + FADES.length * FADE_MS, ...none, card: 0 })
  for (const { n, says, at: moment, trouble = '' } of steps) {
    const words = { n, says, trouble: n === stoppedAt ? 'This isn’t there yet' : trouble, card: 0 }
    const from = Math.max(at(moment), (scenes.at(-1)?.at ?? 0) + FADE_MS)
    for (const [i, some] of [...FADES, 1].entries()) scenes.push({ at: from + i * FADE_MS, ...words, words: some })
  }
  const lines = steps.map(({ n, says, trouble, at: moment }, i) => {
    const next = steps[i + 1]
    return { n, says: trouble ? `${says}. ${trouble}` : says, from: at(moment), to: next ? at(next.at) : end }
  })
  const [first] = frames
  /** @type {Frame[]} */
  const moved = first ? [{ at: 0, file: first.file }] : []
  for (const frame of frames) {
    const when = at(frame.at)
    // Of those that fall on one moment, the last is what was there.
    if (when - (moved.at(-1)?.at ?? 0) < A_FRAME_MS / 2) moved.pop()
    moved.push({ at: moved.length === 0 ? 0 : when, file: frame.file })
  }
  return {
    ...{ frames: moved, scenes, lines, length: end },
    // A little earlier than the tap, so that it is still there.
    steps: steps.map((step) => ({
      ...step,
      still: Math.max(at(step.at) + 5 * FADE_MS, at(step.still) - 2 * A_FRAME_MS),
    })),
  }
}

/** For ffmpeg. The names are all ours. @param {Frame[]} pictures @param {number} length */
function listOf(pictures, length) {
  const parts = pictures.map(({ at, file }, i) => {
    const until = pictures[i + 1]?.at ?? length
    return `file '${file}'\nduration ${Math.max(0.001, (until - at) / 1000).toFixed(3)}\n`
  })
  // It leaves out how long the last one stays, unless it comes once more.
  return `ffconcat version 1.0\n${parts.join('')}file '${pictures.at(-1)?.file ?? ''}'\n`
}

/** One after the other, without making them again. @param {string[]} films @param {string} folder @param {string} to */
export async function joinFilms(films, folder, to) {
  if (films.length === 1) return copyFile(films[0] ?? '', to)
  const list = join(folder, 'whole.txt')
  await writeFile(list, `ffconcat version 1.0\n${films.map((film) => `file '${film}'\n`).join('')}`)
  await ffmpeg('-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', to)
}
