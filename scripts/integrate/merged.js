import { MARKER } from './comment.js'
import { designCalled } from './designs.js'
import { all, must, setting } from './github.js'
import { isOurs } from './issues.js'
import { assets, TAG } from './release.js'
import { allOf } from './untrusted.js'

const DAYS = 30
const A_DAY_MS = 24 * 60 * 60_000
const LABEL = /^Kept until (\d{4}-\d\d-\d\d)$/
const WHOLE = /-(\w+)-whole\.mp4$/

/** @param {Date} date */
const dayOf = (date) => date.toISOString().slice(0, 10)

/** Of something merged, when its time is over. @param {{ label?: string | null }} asset */
export const isOver = (asset) => LABEL.test(asset.label ?? '') && !isKept(asset)

/** Whether a film of something merged still has its time. @param {{ label?: string | null }} asset */
export const isKept = ({ label }, now = new Date()) => (LABEL.exec(label ?? '')?.[1] ?? '') >= dayOf(now)

/**
 * The last whole film of each design stays for a while after the merge, because a link to it may be somewhere. How long
 * is written on the file itself, for whoever clears up later.
 *
 * @param {number} number
 * @param {string} mergedAt
 */
export async function keepWhole(number, mergedAt) {
  const until = dayOf(new Date(Date.parse(mergedAt) + DAYS * A_DAY_MS))
  const films = (await assets()).filter(({ name }) => name.startsWith(allOf(number)) && WHOLE.test(name))
  for (const { id } of films) await must('PATCH', `/releases/assets/${String(id)}`, { label: `Kept until ${until}` })
  if (films.length > 0)
    await sayUntil(
      number,
      films.map(({ name }) => name),
      until,
    )
}

/** @param {number} number @param {string[]} films @param {string} until */
async function sayUntil(number, films, until) {
  const old = (await all(`/issues/${String(number)}/comments`)).find(
    (one) => isOurs(one) && String(one.body).startsWith(MARKER),
  )
  if (!old || String(old.body).includes('> Merged. ')) return
  const at = `${setting('GITHUB_SERVER_URL')}/${setting('GITHUB_REPOSITORY')}/releases/download/${TAG}/`
  const day = new Date(until).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' })
  const links = films
    .map((name) => `[${designCalled(WHOLE.exec(name)?.[1] ?? '')?.name ?? 'the design'}](${at}${name})`)
    .join(', ')
  const line = `> Merged. The whole film stays here until ${day}: ${links}. The single films and pictures are gone.`
  const body = String(old.body).replace('## integrate-it', () => `${line}\n\n## integrate-it`)
  await must('PATCH', `/issues/comments/${String(Number(old.id))}`, { body })
}
